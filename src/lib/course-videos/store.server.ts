import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { FREE_LESSON_LIMIT, isCourseFree } from "@/lib/access";
import type { AppRole } from "@/lib/auth";
import { createMockSupabaseClient } from "@/integrations/supabase/mock";
import { hasModulePermission } from "@/lib/owner/logic";
import { createAuthedSupabase, getOwnerWorkspaceState } from "@/lib/owner/store.server";
import {
  COURSE_VIDEOS_BUCKET,
  SUPPORTED_VIDEO_MIME_TYPES,
  VALID_COURSE_VIDEO_PATH,
  contentTypeForVideoFilename,
  getMaxCourseVideoBytes,
  parseStoredCourseVideoPath,
  toStoredCourseVideoRef,
} from "./utils";

const DATA_DIR = path.resolve(process.cwd(), ".data");
const COURSE_VIDEOS_ROOT = path.resolve(DATA_DIR, "course-videos");
const VIDEO_META_FILE = path.resolve(DATA_DIR, "course-video-meta.json");

let ephemeralSigningKey: string | null = null;

function getSigningKey(): string {
  const configured = process.env["VIDEO_SIGNING_SECRET"];
  if (configured && configured.trim().length >= 16) return configured.trim();

  // Worker request handlers may generate random values, but module evaluation may not.
  ephemeralSigningKey ??= crypto.randomBytes(32).toString("hex");
  return ephemeralSigningKey;
}

export interface CourseVideoRecord {
  id: string;
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  moduleTitle: string;
  originalFilename: string;
  storagePath: string;
  fileSize: number;
  mimeType: string;
  durationSeconds: number | null;
  position: number;
  uploadedBy: string;
  uploadedAt: string;
  published: boolean;
  isFreePreview: boolean | null;
  courseStatus?: "draft" | "published" | "archived" | undefined;
  courseInstructorId?: string | null | undefined;
  createdAt: string;
  updatedAt: string;
}

interface VideoMetaStoreFile {
  byLessonId: Record<string, CourseVideoRecord>;
}

let cachedMeta: VideoMetaStoreFile | null = null;
let cachedBucketStatus: { ready: true; maxFileSizeBytes: number | null } | null = null;
let bucketCheckInFlight: Promise<{ ready: boolean; maxFileSizeBytes: number | null }> | null = null;

function loadMetaStore(): VideoMetaStoreFile {
  if (cachedMeta) return cachedMeta;
  try {
    if (fs.existsSync(VIDEO_META_FILE)) {
      const raw = fs.readFileSync(VIDEO_META_FILE, "utf8");
      const parsed = JSON.parse(raw) as Partial<VideoMetaStoreFile>;
      if (parsed && typeof parsed.byLessonId === "object" && parsed.byLessonId) {
        cachedMeta = { byLessonId: parsed.byLessonId };
        return cachedMeta;
      }
    }
  } catch (err) {
    console.warn("[course-videos] Could not read video metadata store:", err);
  }
  cachedMeta = { byLessonId: {} };
  return cachedMeta;
}

function persistMetaStore(store: VideoMetaStoreFile): void {
  cachedMeta = store;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${VIDEO_META_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, VIDEO_META_FILE);
  } catch (err) {
    console.warn("[course-videos] Could not persist video metadata:", err);
  }
}

export function clearVideoMetaCacheForTests(): void {
  cachedMeta = null;
}

export function listVideoMetadataForCourse(courseId: string): CourseVideoRecord[] {
  const store = loadMetaStore();
  return Object.values(store.byLessonId)
    .filter((r) => r.courseId === courseId)
    .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
}

export function getVideoMetadataByLesson(lessonId: string): CourseVideoRecord | null {
  const store = loadMetaStore();
  return store.byLessonId[lessonId] ?? null;
}

export function upsertVideoMetadata(record: CourseVideoRecord): CourseVideoRecord {
  const store = loadMetaStore();
  const next: VideoMetaStoreFile = {
    byLessonId: {
      ...store.byLessonId,
      [record.lessonId]: {
        ...record,
        updatedAt: new Date().toISOString(),
      },
    },
  };
  persistMetaStore(next);
  return next.byLessonId[record.lessonId]!;
}

export function patchVideoMetadata(
  lessonId: string,
  patch: Partial<
    Pick<
      CourseVideoRecord,
      | "lessonTitle"
      | "moduleTitle"
      | "durationSeconds"
      | "position"
      | "published"
      | "isFreePreview"
      | "storagePath"
      | "originalFilename"
      | "fileSize"
      | "mimeType"
      | "courseStatus"
      | "courseInstructorId"
    >
  >,
): CourseVideoRecord | null {
  const store = loadMetaStore();
  const existing = store.byLessonId[lessonId];
  if (!existing) return null;
  const updated: CourseVideoRecord = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  persistMetaStore({
    byLessonId: {
      ...store.byLessonId,
      [lessonId]: updated,
    },
  });
  return updated;
}

export function deleteVideoMetadataByLesson(lessonId: string): CourseVideoRecord | null {
  const store = loadMetaStore();
  const existing = store.byLessonId[lessonId] ?? null;
  if (!existing) return null;
  const nextMap = { ...store.byLessonId };
  delete nextMap[lessonId];
  persistMetaStore({ byLessonId: nextMap });
  return existing;
}

export function reorderVideoMetadata(
  courseId: string,
  orderedLessonIds: string[],
): CourseVideoRecord[] {
  const store = loadMetaStore();
  const nextMap = { ...store.byLessonId };
  const now = new Date().toISOString();
  orderedLessonIds.forEach((lessonId, idx) => {
    const rec = nextMap[lessonId];
    if (rec && rec.courseId === courseId) {
      nextMap[lessonId] = { ...rec, position: idx + 1, updatedAt: now };
    }
  });
  persistMetaStore({ byLessonId: nextMap });
  return listVideoMetadataForCourse(courseId);
}

export function resolveSafeLocalVideoPath(storagePath: string): string {
  const normalized = storagePath.trim().replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || !VALID_COURSE_VIDEO_PATH.test(normalized)) {
    throw new Error("Invalid video storage path.");
  }
  const resolved = path.resolve(COURSE_VIDEOS_ROOT, normalized);
  if (!resolved.startsWith(COURSE_VIDEOS_ROOT + path.sep)) {
    throw new Error("Video path escapes allowed storage directory.");
  }
  return resolved;
}

export interface CourseVideosBucketStatus {
  ready: boolean;
  maxFileSizeBytes: number | null;
}

export async function ensureCourseVideosBucket(): Promise<CourseVideosBucketStatus> {
  const supabaseUrl = process.env["SUPABASE_URL"];
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!supabaseUrl || !serviceKey) {
    return { ready: false, maxFileSizeBytes: null };
  }

  if (cachedBucketStatus) {
    return cachedBucketStatus;
  }

  if (!bucketCheckInFlight) {
    bucketCheckInFlight = (async (): Promise<CourseVideosBucketStatus> => {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const firstCheck = await supabaseAdmin.storage.getBucket(COURSE_VIDEOS_BUCKET);
        if (!firstCheck.error && firstCheck.data) {
          const rawLimit = firstCheck.data.file_size_limit;
          const maxFileSizeBytes =
            typeof rawLimit === "number" && Number.isFinite(rawLimit) && rawLimit > 0
              ? rawLimit
              : null;
          cachedBucketStatus = { ready: true, maxFileSizeBytes };
          return cachedBucketStatus;
        }

        const primaryCreate = await supabaseAdmin.storage.createBucket(COURSE_VIDEOS_BUCKET, {
          public: false,
          fileSizeLimit: getMaxCourseVideoBytes(),
          allowedMimeTypes: [...SUPPORTED_VIDEO_MIME_TYPES, "application/octet-stream"],
        });

        if (
          primaryCreate.error &&
          !/already exists|duplicate/i.test(primaryCreate.error.message)
        ) {
          // Retry with plan-default limits if project tier caps object file_size_limit or mime rules
          const fallbackCreate = await supabaseAdmin.storage.createBucket(COURSE_VIDEOS_BUCKET, {
            public: false,
          });
          if (
            fallbackCreate.error &&
            !/already exists|duplicate/i.test(fallbackCreate.error.message)
          ) {
            console.warn("[course-videos] createBucket warning:", fallbackCreate.error.message);
          }
        }

        const verifyCheck = await supabaseAdmin.storage.getBucket(COURSE_VIDEOS_BUCKET);
        if (!verifyCheck.error && verifyCheck.data) {
          const rawLimit = verifyCheck.data.file_size_limit;
          const maxFileSizeBytes =
            typeof rawLimit === "number" && Number.isFinite(rawLimit) && rawLimit > 0
              ? rawLimit
              : null;
          cachedBucketStatus = { ready: true, maxFileSizeBytes };
          return cachedBucketStatus;
        }

        return { ready: false, maxFileSizeBytes: null };
      } catch (err) {
        console.warn("[course-videos] createBucket check failed:", err);
        return { ready: false, maxFileSizeBytes: null };
      } finally {
        bucketCheckInFlight = null;
      }
    })();
  }

  return bucketCheckInFlight;
}

export interface AuthContext {
  userId: string;
  roles: AppRole[];
  supabase: SupabaseClient<Database>;
  isMock: boolean;
}

export async function authenticateVideoRequest(
  request: Request,
  supabaseOverride?: SupabaseClient<Database>,
): Promise<{ ok: true; auth: AuthContext } | { ok: false; response: Response }> {
  const supabaseUrl = process.env["SUPABASE_URL"];
  const supabaseKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const authHeader = request.headers.get("authorization");

  if (!supabaseUrl || !supabaseKey || supabaseOverride) {
    const mockClient = supabaseOverride ?? createMockSupabaseClient();
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
      return {
        ok: false,
        response: Response.json({ error: "Unauthorized: Bearer token required." }, { status: 401 }),
      };
    }
    let userId: string | null = null;
    if (token.startsWith("mock.")) {
      try {
        const decoded = Buffer.from(token.split(".")[1] ?? "", "base64").toString("utf8").trim();
        if (decoded) userId = decoded;
      } catch {
        userId = null;
      }
    } else {
      const { data } = await mockClient.auth.getUser();
      userId = data.user?.id ?? null;
    }
    if (!userId) {
      return {
        ok: false,
        response: Response.json({ error: "Unauthorized: sign in required." }, { status: 401 }),
      };
    }
    const { data: roleRows } = await mockClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const roles = (roleRows ?? []).map((r) => r.role as AppRole);
    return {
      ok: true,
      auth: {
        userId,
        roles,
        supabase: mockClient,
        isMock: true,
      },
    };
  }

  if (!authHeader?.startsWith("Bearer ")) {
    return {
      ok: false,
      response: Response.json({ error: "Unauthorized: Bearer token required." }, { status: 401 }),
    };
  }
  const token = authHeader.slice(7).trim();
  const supabase = createAuthedSupabase(supabaseUrl, supabaseKey, token);
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(token);
  const userId = claimsData?.claims?.sub;
  if (claimsError || !userId) {
    return {
      ok: false,
      response: Response.json({ error: "Unauthorized: invalid session." }, { status: 401 }),
    };
  }

  const { data: roleRows, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (roleError) {
    return {
      ok: false,
      response: Response.json({ error: "Could not verify user roles." }, { status: 500 }),
    };
  }

  return {
    ok: true,
    auth: {
      userId,
      roles: (roleRows ?? []).map((r) => r.role as AppRole),
      supabase: supabase as unknown as SupabaseClient<Database>,
      isMock: false,
    },
  };
}

export async function authorizeCourseVideoManager(
  request: Request,
  options: {
    courseId?: string | null;
    action?: "view" | "create" | "edit" | "delete";
    supabaseOverride?: SupabaseClient<Database>;
  } = {},
): Promise<{ ok: true; auth: AuthContext } | { ok: false; response: Response }> {
  const res = await authenticateVideoRequest(request, options.supabaseOverride);
  if (!res.ok) return res;

  const { auth } = res;
  const action = options.action ?? "edit";
  const isOwner = auth.roles.includes("owner");
  const isAdmin = auth.roles.includes("admin");
  const isInstructor = auth.roles.includes("instructor");

  if (!isOwner && !isAdmin && !isInstructor) {
    return {
      ok: false,
      response: Response.json(
        { error: "Forbidden: only academy staff or instructors can manage course videos." },
        { status: 403 },
      ),
    };
  }

  const state = getOwnerWorkspaceState();
  if (!hasModulePermission(state.rolePermissions, auth.roles, "courses", action)) {
    return {
      ok: false,
      response: Response.json(
        { error: `Forbidden: your role lacks "${action}" permission on courses.` },
        { status: 403 },
      ),
    };
  }

  if (options.courseId && isInstructor && !isOwner && !isAdmin) {
    const { data: course } = await auth.supabase
      .from("courses")
      .select("id,instructor_id")
      .eq("id", options.courseId)
      .maybeSingle();

    if (course && course.instructor_id !== auth.userId) {
      return {
        ok: false,
        response: Response.json(
          { error: "Forbidden: you can only manage videos for courses assigned to you." },
          { status: 403 },
        ),
      };
    }

    if (!course && !auth.isMock) {
      return {
        ok: false,
        response: Response.json({ error: "Course not found or inaccessible." }, { status: 404 }),
      };
    }

    if (!course && auth.isMock) {
      const existingCourseMeta = listVideoMetadataForCourse(options.courseId);
      const foreign = existingCourseMeta.some(
        (m) => m.courseInstructorId && m.courseInstructorId !== auth.userId,
      );
      if (foreign) {
        return {
          ok: false,
          response: Response.json(
            { error: "Forbidden: you can only manage videos for courses assigned to you." },
            { status: 403 },
          ),
        };
      }
    }
  }

  return { ok: true, auth };
}

export async function streamVideoToLocalStorage(params: {
  storagePath: string;
  stream: ReadableStream<Uint8Array>;
  maxBytes?: number;
}): Promise<number> {
  const maxBytes = params.maxBytes ?? getMaxCourseVideoBytes();
  const localPath = resolveSafeLocalVideoPath(params.storagePath);
  fs.mkdirSync(path.dirname(localPath), { recursive: true });

  const tmpPath = `${localPath}.uploading`;
  const nodeReadable = Readable.fromWeb(params.stream as never);
  const writeStream = fs.createWriteStream(tmpPath);

  let totalBytes = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      nodeReadable.on("data", (chunk: Buffer) => {
        totalBytes += chunk.byteLength;
        if (totalBytes > maxBytes) {
          const maxMb = Math.round(maxBytes / (1024 * 1024));
          nodeReadable.destroy(new Error(`Video exceeds the ${maxMb} MB maximum file size limit.`));
        }
      });
      nodeReadable.on("error", reject);
      writeStream.on("error", reject);
      writeStream.on("finish", resolve);
      nodeReadable.pipe(writeStream);
    });

    if (totalBytes <= 0) {
      throw new Error("Uploaded video stream is empty.");
    }

    fs.renameSync(tmpPath, localPath);
    return totalBytes;
  } catch (err) {
    try {
      writeStream.destroy();
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors
    }
    throw err;
  }
}

export async function saveVideoBufferToLocalStorage(params: {
  storagePath: string;
  bytes: Buffer;
}): Promise<number> {
  const maxBytes = getMaxCourseVideoBytes();
  if (!params.bytes || params.bytes.byteLength <= 0) {
    throw new Error("Uploaded video file is empty.");
  }
  if (params.bytes.byteLength > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`Video exceeds the ${maxMb} MB maximum file size limit.`);
  }
  const localPath = resolveSafeLocalVideoPath(params.storagePath);
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, params.bytes);
  return params.bytes.byteLength;
}

const VALID_UPLOAD_ID = /^[a-zA-Z0-9_-]{8,64}$/;
const MAX_VIDEO_CHUNK_BYTES = 16 * 1024 * 1024;

function resolveChunkTempPath(localPath: string, uploadId: string): string {
  const safeId = uploadId.trim();
  if (!VALID_UPLOAD_ID.test(safeId)) {
    throw new Error("Invalid chunk upload session identifier.");
  }
  const partPath = path.resolve(`${localPath}.part.${safeId}`);
  if (!partPath.startsWith(COURSE_VIDEOS_ROOT + path.sep)) {
    throw new Error("Chunk temp path escapes allowed storage directory.");
  }
  return partPath;
}

export async function appendVideoChunkToLocalStorage(params: {
  storagePath: string;
  uploadId: string;
  chunkIndex: number;
  totalChunks: number;
  chunkBytes: Uint8Array;
  maxBytes?: number | undefined;
}): Promise<{ completed: boolean; bytesWritten: number; totalBytes: number }> {
  const maxBytes = params.maxBytes ?? getMaxCourseVideoBytes();
  if (
    !Number.isInteger(params.chunkIndex) ||
    !Number.isInteger(params.totalChunks) ||
    params.totalChunks < 1 ||
    params.totalChunks > 2000 ||
    params.chunkIndex < 0 ||
    params.chunkIndex >= params.totalChunks
  ) {
    throw new Error("Invalid video chunk sequence parameters.");
  }

  if (params.chunkBytes.byteLength <= 0) {
    throw new Error("Video chunk payload is empty.");
  }
  if (params.chunkBytes.byteLength > MAX_VIDEO_CHUNK_BYTES) {
    throw new Error("Video chunk exceeds maximum per-request chunk size.");
  }

  const localPath = resolveSafeLocalVideoPath(params.storagePath);
  const partPath = resolveChunkTempPath(localPath, params.uploadId);
  fs.mkdirSync(path.dirname(localPath), { recursive: true });

  if (params.chunkIndex === 0) {
    if (params.chunkBytes.byteLength > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      throw new Error(`Video exceeds the ${maxMb} MB maximum file size limit.`);
    }
    fs.writeFileSync(partPath, params.chunkBytes);
  } else {
    if (!fs.existsSync(partPath)) {
      throw new Error("Upload session expired or received out-of-order chunk; please retry.");
    }
    const existingSize = fs.statSync(partPath).size;
    if (existingSize + params.chunkBytes.byteLength > maxBytes) {
      fs.unlinkSync(partPath);
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      throw new Error(`Video exceeds the ${maxMb} MB maximum file size limit.`);
    }
    fs.appendFileSync(partPath, params.chunkBytes);
  }

  const totalBytes = fs.statSync(partPath).size;
  if (totalBytes > maxBytes) {
    fs.unlinkSync(partPath);
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`Video exceeds the ${maxMb} MB maximum file size limit.`);
  }

  if (params.chunkIndex === params.totalChunks - 1) {
    if (totalBytes <= 0) {
      if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      throw new Error("Uploaded video file is empty.");
    }
    fs.renameSync(partPath, localPath);
    return {
      completed: true,
      bytesWritten: params.chunkBytes.byteLength,
      totalBytes,
    };
  }

  return {
    completed: false,
    bytesWritten: params.chunkBytes.byteLength,
    totalBytes,
  };
}

export function cleanupPartialVideoChunks(
  storagePath: string,
  uploadId?: string | undefined,
): void {
  const localPath = resolveSafeLocalVideoPath(storagePath);
  if (uploadId) {
    const partPath = resolveChunkTempPath(localPath, uploadId);
    if (fs.existsSync(partPath)) {
      fs.unlinkSync(partPath);
    }
    return;
  }

  const dir = path.dirname(localPath);
  if (!fs.existsSync(dir)) return;
  const prefix = `${path.basename(localPath)}.part.`;
  for (const entry of fs.readdirSync(dir)) {
    if (entry.startsWith(prefix)) {
      const candidate = path.resolve(dir, entry);
      if (candidate.startsWith(COURSE_VIDEOS_ROOT + path.sep) && fs.existsSync(candidate)) {
        fs.unlinkSync(candidate);
      }
    }
  }
}

export async function mirrorLocalVideoToSupabaseBucket(params: {
  storagePath: string;
  mimeType: string;
}): Promise<boolean> {
  const bucketStatus = await ensureCourseVideosBucket();
  if (!bucketStatus.ready) return false;
  const localPath = resolveSafeLocalVideoPath(params.storagePath);
  if (!fs.existsSync(localPath)) return false;

  const fileSize = fs.statSync(localPath).size;
  if (bucketStatus.maxFileSizeBytes && fileSize > bucketStatus.maxFileSizeBytes) {
    return false;
  }

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const stream = fs.createReadStream(localPath);
    const { error } = await supabaseAdmin.storage
      .from(COURSE_VIDEOS_BUCKET)
      .upload(params.storagePath, stream as unknown as Blob, {
        contentType: params.mimeType,
        upsert: false,
      });
    if (error) {
      console.warn("[course-videos] Supabase bucket upload warning:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[course-videos] Supabase bucket upload error:", err);
    return false;
  }
}

export async function deleteStoredCourseVideo(storagePath: string): Promise<void> {
  const normalized = storagePath.trim().replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || !VALID_COURSE_VIDEO_PATH.test(normalized)) {
    throw new Error("Invalid video storage path.");
  }

  try {
    const localPath = resolveSafeLocalVideoPath(normalized);
    if (fs.existsSync(localPath)) {
      fs.unlinkSync(localPath);
    }
    cleanupPartialVideoChunks(normalized);
    const dir = path.dirname(localPath);
    if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
      fs.rmdirSync(dir);
    }
  } catch (err) {
    console.warn("[course-videos] Local video delete warning:", err);
  }

  const supabaseUrl = process.env["SUPABASE_URL"];
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (supabaseUrl && serviceKey) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.storage.from(COURSE_VIDEOS_BUCKET).remove([normalized]);
    } catch (err) {
      console.warn("[course-videos] Supabase storage remove warning:", err);
    }
  }
}

export function signVideoStreamToken(params: {
  storagePath: string;
  userId: string;
  expiresAt: number;
}): string {
  const payload = `${params.storagePath}|${params.userId}|${params.expiresAt}`;
  return crypto.createHmac("sha256", getSigningKey()).update(payload).digest("hex");
}

export function verifyVideoStreamToken(params: {
  storagePath: string;
  userId: string;
  expiresAt: number;
  token: string;
}): boolean {
  if (!params.token || !Number.isFinite(params.expiresAt)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (params.expiresAt < nowSec) return false;
  const expected = signVideoStreamToken({
    storagePath: params.storagePath,
    userId: params.userId,
    expiresAt: params.expiresAt,
  });
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(params.token.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSignedLocalStreamUrl(params: {
  storagePath: string;
  userId: string;
  ttlSeconds?: number;
}): { url: string; expiresIn: number } {
  const ttlSeconds = params.ttlSeconds ?? 1800;
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const token = signVideoStreamToken({
    storagePath: params.storagePath,
    userId: params.userId,
    expiresAt,
  });
  const url = `/api/course-videos/stream/${params.storagePath}?exp=${expiresAt}&uid=${encodeURIComponent(
    params.userId,
  )}&token=${encodeURIComponent(token)}`;
  return { url, expiresIn: ttlSeconds };
}

export async function authorizeAndResolvePlaybackUrl(
  request: Request,
  params: {
    lessonId: string;
    courseId?: string | null;
    supabaseOverride?: SupabaseClient<Database>;
  },
): Promise<
  | {
      ok: true;
      url: string;
      expiresIn: number | null;
      mimeType: string;
      durationSeconds: number | null;
      metadata: CourseVideoRecord | null;
    }
  | { ok: false; response: Response }
> {
  const authRes = await authenticateVideoRequest(request, params.supabaseOverride);
  if (!authRes.ok) return authRes;

  const { auth } = authRes;
  const meta = getVideoMetadataByLesson(params.lessonId);

  const { data: lesson } = await auth.supabase
    .from("lessons")
    .select("id,course_id,position,title,duration_minutes")
    .eq("id", params.lessonId)
    .maybeSingle();

  const resolvedCourseId = lesson?.course_id ?? meta?.courseId ?? params.courseId ?? null;
  if (!resolvedCourseId) {
    return {
      ok: false,
      response: Response.json({ error: "Lesson not found." }, { status: 404 }),
    };
  }

  const { data: course } = await auth.supabase
    .from("courses")
    .select("id,status,instructor_id")
    .eq("id", resolvedCourseId)
    .maybeSingle();

  const isStaff =
    auth.roles.includes("owner") ||
    auth.roles.includes("admin") ||
    auth.roles.includes("instructor");
  const instructorId = course?.instructor_id ?? meta?.courseInstructorId ?? null;
  const isCourseInstructor = Boolean(instructorId && instructorId === auth.userId);

  if (!isStaff && !isCourseInstructor) {
    const courseStatus = course?.status ?? meta?.courseStatus ?? "draft";
    if (courseStatus !== "published") {
      return {
        ok: false,
        response: Response.json({ error: "Course is not published yet." }, { status: 403 }),
      };
    }
    if (meta && meta.published === false) {
      return {
        ok: false,
        response: Response.json(
          { error: "This lesson video is currently unpublished." },
          { status: 403 },
        ),
      };
    }

    const { data: courseLessons } = await auth.supabase
      .from("lessons")
      .select("id,position")
      .eq("course_id", resolvedCourseId)
      .order("position")
      .order("id");

    let lessonIndex = (courseLessons ?? []).findIndex((l) => l.id === params.lessonId);
    if (lessonIndex < 0 && meta) {
      lessonIndex = Math.max(0, meta.position - 1);
    }

    const ws = getOwnerWorkspaceState();
    const courseMeta = ws.courseMeta[resolvedCourseId];
    const isFreeCourse = isCourseFree(courseMeta?.priceEtb, courseMeta?.pricingType);

    const freePreviewAllowed =
      isFreeCourse ||
      meta?.isFreePreview === true ||
      (meta?.isFreePreview !== false && lessonIndex >= 0 && lessonIndex < FREE_LESSON_LIMIT);

    if (!freePreviewAllowed) {
      const { data: paidRows } = await auth.supabase
        .from("payments")
        .select("id")
        .eq("user_id", auth.userId)
        .eq("course_id", resolvedCourseId)
        .eq("status", "approved")
        .limit(1);

      const wsUnlocked = ws.enrollmentRequests.some(
        (er) =>
          er.studentId === auth.userId &&
          er.courseId === resolvedCourseId &&
          er.status === "approved",
      );

      if ((paidRows ?? []).length === 0 && !wsUnlocked) {
        return {
          ok: false,
          response: Response.json(
            { error: "Forbidden: unlock this course to stream this lesson video." },
            { status: 403 },
          ),
        };
      }
    }
  }

  let rawMediaUrl: string | null = null;
  const { data: mediaRow } = await auth.supabase
    .from("lesson_media")
    .select("video_url")
    .eq("lesson_id", params.lessonId)
    .maybeSingle();

  if (mediaRow?.video_url) {
    rawMediaUrl = mediaRow.video_url.trim();
  } else if (meta?.storagePath) {
    rawMediaUrl = toStoredCourseVideoRef(meta.storagePath);
  }

  if (!rawMediaUrl) {
    return {
      ok: false,
      response: Response.json({ error: "No video attached to this lesson." }, { status: 404 }),
    };
  }

  const storedPath = parseStoredCourseVideoPath(rawMediaUrl);
  if (storedPath) {
    const supabaseUrl = process.env["SUPABASE_URL"];
    const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
    if (supabaseUrl && serviceKey) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: signed, error: signedErr } = await supabaseAdmin.storage
          .from(COURSE_VIDEOS_BUCKET)
          .createSignedUrl(storedPath, 1800);
        if (!signedErr && signed?.signedUrl) {
          return {
            ok: true,
            url: signed.signedUrl,
            expiresIn: 1800,
            mimeType: meta?.mimeType || contentTypeForVideoFilename(storedPath),
            durationSeconds:
              meta?.durationSeconds ??
              (lesson?.duration_minutes ? lesson.duration_minutes * 60 : null),
            metadata: meta,
          };
        }
      } catch (err) {
        console.warn("[course-videos] Supabase createSignedUrl fallback to local:", err);
      }
    }

    const localPath = resolveSafeLocalVideoPath(storedPath);
    if (!fs.existsSync(localPath)) {
      return {
        ok: false,
        response: Response.json(
          { error: "Stored video file could not be found in storage." },
          { status: 404 },
        ),
      };
    }

    const signedLocal = createSignedLocalStreamUrl({
      storagePath: storedPath,
      userId: auth.userId,
      ttlSeconds: 1800,
    });

    return {
      ok: true,
      url: signedLocal.url,
      expiresIn: signedLocal.expiresIn,
      mimeType: meta?.mimeType || contentTypeForVideoFilename(storedPath),
      durationSeconds:
        meta?.durationSeconds ?? (lesson?.duration_minutes ? lesson.duration_minutes * 60 : null),
      metadata: meta,
    };
  }

  // External YouTube/HTTPS URL or bundled /videos/... clip
  if (
    rawMediaUrl.startsWith("/") ||
    rawMediaUrl.startsWith("https://") ||
    rawMediaUrl.startsWith("http://")
  ) {
    return {
      ok: true,
      url: rawMediaUrl,
      expiresIn: null,
      mimeType: meta?.mimeType || "video/mp4",
      durationSeconds:
        meta?.durationSeconds ?? (lesson?.duration_minutes ? lesson.duration_minutes * 60 : null),
      metadata: meta,
    };
  }

  return {
    ok: false,
    response: Response.json({ error: "Unsupported video source format." }, { status: 400 }),
  };
}

export function parseByteRange(
  rangeHeader: string | null,
  fileSize: number,
): { start: number; end: number } | null {
  if (!rangeHeader || !rangeHeader.startsWith("bytes=") || fileSize <= 0) return null;
  const spec = rangeHeader.slice(6).split(",")[0]?.trim() ?? "";
  const match = /^(\d*)-(\d*)$/.exec(spec);
  if (!match) return null;

  const rawStart = match[1];
  const rawEnd = match[2];

  if (!rawStart && !rawEnd) return null;

  if (!rawStart && rawEnd) {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    const start = Math.max(0, fileSize - suffix);
    return { start, end: fileSize - 1 };
  }

  const start = Number(rawStart);
  const end = rawEnd ? Math.min(fileSize - 1, Number(rawEnd)) : fileSize - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= fileSize || end < start) {
    return null;
  }

  return { start, end };
}

export function readLocalVideoChunk(
  storagePath: string,
  rangeHeader: string | null,
):
  | { status: 200; bytes: Uint8Array; totalSize: number; contentType: string }
  | { status: 206; bytes: Uint8Array; start: number; end: number; totalSize: number; contentType: string }
  | { status: 404 | 416; totalSize?: number } {
  const localPath = resolveSafeLocalVideoPath(storagePath);
  if (!fs.existsSync(localPath)) return { status: 404 };
  const stat = fs.statSync(localPath);
  if (!stat.isFile()) return { status: 404 };

  const totalSize = stat.size;
  const contentType = contentTypeForVideoFilename(storagePath);

  if (!rangeHeader) {
    // Cap initial non-range response stream via full read stream on route, or chunk here for small files
    const buf = fs.readFileSync(localPath);
    return { status: 200, bytes: new Uint8Array(buf), totalSize, contentType };
  }

  const parsed = parseByteRange(rangeHeader, totalSize);
  if (!parsed) {
    return { status: 416, totalSize };
  }

  const length = parsed.end - parsed.start + 1;
  const fd = fs.openSync(localPath, "r");
  try {
    const buf = Buffer.allocUnsafe(length);
    fs.readSync(fd, buf, 0, length, parsed.start);
    return {
      status: 206,
      bytes: new Uint8Array(buf),
      start: parsed.start,
      end: parsed.end,
      totalSize,
      contentType,
    };
  } finally {
    fs.closeSync(fd);
  }
}

export function createLocalVideoWebStream(
  storagePath: string,
  range?: { start: number; end: number },
): { stream: ReadableStream<Uint8Array>; totalSize: number; contentType: string } | null {
  const localPath = resolveSafeLocalVideoPath(storagePath);
  if (!fs.existsSync(localPath)) return null;
  const stat = fs.statSync(localPath);
  if (!stat.isFile()) return null;

  const nodeStream = range
    ? fs.createReadStream(localPath, { start: range.start, end: range.end })
    : fs.createReadStream(localPath);

  return {
    stream: Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>,
    totalSize: stat.size,
    contentType: contentTypeForVideoFilename(storagePath),
  };
}
