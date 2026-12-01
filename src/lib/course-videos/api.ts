import * as tus from "tus-js-client";
import { supabase } from "@/integrations/supabase/client";
import {
  COURSE_VIDEOS_BUCKET,
  toStoredCourseVideoRef,
  validateVideoFile,
} from "./utils";

export interface VideoUploadProgress {
  loaded: number;
  total: number;
  percent: number;
}

export interface UploadedStorageVideo {
  storagePath: string;
  videoRef: string;
  fileSize: number;
  mimeType: string;
}

export interface CourseVideoMetadataItem {
  id: string;
  courseId: string;
  lessonId: string;
  lessonTitle?: string;
  moduleTitle: string;
  originalFilename?: string;
  storagePath?: string;
  fileSize?: number;
  mimeType?: string;
  durationSeconds: number | null;
  position: number;
  uploadedBy?: string;
  uploadedAt?: string;
  published: boolean;
  isFreePreview: boolean | null;
}

export async function getVideoAuthToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  let token = data.session?.access_token;
  if (!token) {
    const userRes = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
    const userId = userRes.data.user?.id;
    if (userId) {
      token = `mock.${btoa(userId)}.token`;
    }
  }
  return token ?? "";
}

function getLiveSupabaseConfig(token: string): { url: string; anonKey: string } | null {
  const url =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env["VITE_SUPABASE_URL"] as string | undefined)
      : undefined;
  const anonKey =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined)
      : undefined;

  if (!url || !anonKey || !token || token.startsWith("mock.")) {
    return null;
  }
  return { url: url.replace(/\/+$/, ""), anonKey };
}

export const COURSE_VIDEO_CHUNK_BYTES = 5 * 1024 * 1024;

export async function cleanupOrphanedVideoObject(
  storagePath: string,
  uploadId?: string | undefined,
): Promise<void> {
  const token = await getVideoAuthToken();
  if (!token || !storagePath) return;

  await fetch("/api/course-videos/upload", {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(uploadId ? { storagePath, uploadId } : { storagePath }),
  }).catch(() => {});

  if (!uploadId) {
    const live = getLiveSupabaseConfig(token);
    if (live) {
      await supabase.storage.from(COURSE_VIDEOS_BUCKET).remove([storagePath]).catch(() => {});
    }
  }
}

async function uploadViaTusResumable(params: {
  file: File;
  storagePath: string;
  mimeType: string;
  token: string;
  supabaseUrl: string;
  anonKey: string;
  onProgress?: ((p: VideoUploadProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
}): Promise<void> {
  const { file, storagePath, mimeType, token, supabaseUrl, anonKey, onProgress, signal } = params;

  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Upload cancelled", "AbortError"));
      return;
    }

    let settled = false;
    const upload = new tus.Upload(file, {
      endpoint: `${supabaseUrl}/storage/v1/upload/resumable`,
      retryDelays: [0, 1000, 3000, 5000],
      headers: {
        authorization: `Bearer ${token}`,
        apikey: anonKey,
        "x-upsert": "false",
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: 6 * 1024 * 1024,
      metadata: {
        bucketName: COURSE_VIDEOS_BUCKET,
        objectName: storagePath,
        contentType: mimeType,
        cacheControl: "3600",
      },
      onError(error) {
        if (settled) return;
        settled = true;
        cleanupAbort();
        reject(error instanceof Error ? error : new Error(String(error)));
      },
      onProgress(bytesUploaded, bytesTotal) {
        const total = bytesTotal > 0 ? bytesTotal : file.size;
        const percent = total > 0 ? Math.min(100, Math.round((bytesUploaded / total) * 100)) : 0;
        onProgress?.({ loaded: bytesUploaded, total, percent });
      },
      onSuccess() {
        if (settled) return;
        settled = true;
        cleanupAbort();
        onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
        resolve();
      },
    });

    const onAbort = () => {
      if (settled) return;
      settled = true;
      void upload.abort(true).catch(() => {});
      cleanupAbort();
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    const cleanupAbort = () => {
      signal?.removeEventListener("abort", onAbort);
    };

    signal?.addEventListener("abort", onAbort, { once: true });
    upload.start();
  });
}

function createChunkUploadId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, "");
  }
  return `upl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function sendChunkXhr(params: {
  chunk: Blob;
  chunkIndex: number;
  totalChunks: number;
  totalFileSize: number;
  chunkOffset: number;
  uploadId: string;
  fileName: string;
  courseId: string;
  storagePath: string;
  mimeType: string;
  lessonPosition: number;
  token: string;
  onProgress?: ((p: VideoUploadProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
}): Promise<{
  ok?: boolean;
  completed?: boolean;
  error?: string;
  storagePath?: string;
  videoRef?: string;
  fileSize?: number;
  mimeType?: string;
}> {
  const {
    chunk,
    chunkIndex,
    totalChunks,
    totalFileSize,
    chunkOffset,
    uploadId,
    fileName,
    courseId,
    storagePath,
    mimeType,
    lessonPosition,
    token,
    onProgress,
    signal,
  } = params;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Upload cancelled", "AbortError"));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/course-videos/upload", true);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("x-upload-mode", "chunk");
    xhr.setRequestHeader("x-upload-id", uploadId);
    xhr.setRequestHeader("x-chunk-index", String(chunkIndex));
    xhr.setRequestHeader("x-total-chunks", String(totalChunks));
    xhr.setRequestHeader("x-course-id", courseId);
    xhr.setRequestHeader("x-storage-path", storagePath);
    xhr.setRequestHeader("x-file-name", encodeURIComponent(fileName));
    xhr.setRequestHeader("x-file-size", String(totalFileSize));
    xhr.setRequestHeader("x-file-mime", mimeType);
    xhr.setRequestHeader("x-lesson-position", String(lessonPosition));

    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
    };

    const onAbort = () => {
      xhr.abort();
      cleanup();
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    xhr.upload.onprogress = (ev) => {
      if (totalFileSize <= 0) return;
      const chunkLoaded = ev.lengthComputable ? ev.loaded : chunk.size;
      const cumulative = Math.min(totalFileSize, chunkOffset + chunkLoaded);
      const percent = Math.min(99, Math.round((cumulative / totalFileSize) * 100));
      onProgress?.({ loaded: cumulative, total: totalFileSize, percent });
    };

    xhr.onload = () => {
      cleanup();
      let payload: {
        ok?: boolean;
        completed?: boolean;
        error?: string;
        storagePath?: string;
        videoRef?: string;
        fileSize?: number;
        mimeType?: string;
      } | null = null;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && payload?.ok) {
        const cumulative = Math.min(totalFileSize, chunkOffset + chunk.size);
        const percent =
          chunkIndex === totalChunks - 1
            ? 100
            : Math.min(99, Math.round((cumulative / Math.max(1, totalFileSize)) * 100));
        onProgress?.({ loaded: cumulative, total: totalFileSize, percent });
        resolve(payload);
      } else {
        reject(new Error(payload?.error || `Video upload failed (${xhr.status || "network"}).`));
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error("Network error while uploading video chunk."));
    };

    xhr.onabort = () => {
      cleanup();
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    xhr.send(chunk);
  });
}

async function uploadViaChunkedServer(params: {
  file: File;
  courseId: string;
  storagePath: string;
  mimeType: string;
  lessonPosition: number;
  token: string;
  onProgress?: ((p: VideoUploadProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
}): Promise<UploadedStorageVideo> {
  const { file, courseId, storagePath, mimeType, lessonPosition, token, onProgress, signal } =
    params;

  const totalChunks = Math.max(1, Math.ceil(file.size / COURSE_VIDEO_CHUNK_BYTES));
  const uploadId = createChunkUploadId();
  let lastPayload: {
    storagePath?: string;
    videoRef?: string;
    fileSize?: number;
    mimeType?: string;
  } | null = null;

  try {
    for (let idx = 0; idx < totalChunks; idx += 1) {
      if (signal?.aborted) {
        throw new DOMException("Upload cancelled", "AbortError");
      }

      const start = idx * COURSE_VIDEO_CHUNK_BYTES;
      const end = Math.min(file.size, start + COURSE_VIDEO_CHUNK_BYTES);
      const chunk = file.slice(start, end, mimeType);

      lastPayload = await sendChunkXhr({
        chunk,
        chunkIndex: idx,
        totalChunks,
        totalFileSize: file.size,
        chunkOffset: start,
        uploadId,
        fileName: file.name,
        courseId,
        storagePath,
        mimeType,
        lessonPosition,
        token,
        onProgress,
        signal,
      });
    }

    onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
    return {
      storagePath: lastPayload?.storagePath ?? storagePath,
      videoRef: lastPayload?.videoRef ?? toStoredCourseVideoRef(storagePath),
      fileSize: lastPayload?.fileSize ?? file.size,
      mimeType: lastPayload?.mimeType ?? mimeType,
    };
  } catch (err) {
    await cleanupOrphanedVideoObject(storagePath, uploadId).catch(() => {});
    throw err;
  }
}

export async function uploadVideoFileToStorage(params: {
  courseId: string;
  file: File;
  lessonPosition: number;
  onProgress?: ((p: VideoUploadProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
}): Promise<UploadedStorageVideo> {
  const check = validateVideoFile(params.file);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const token = await getVideoAuthToken();
  if (!token) {
    throw new Error("Sign in required before uploading course videos.");
  }

  const prepRes = await fetch("/api/course-videos/upload", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: "prepare",
      courseId: params.courseId,
      filename: params.file.name,
      mimeType: check.mimeType,
      fileSize: params.file.size,
      lessonPosition: params.lessonPosition,
    }),
    ...(params.signal ? { signal: params.signal } : {}),
  });

  const prepJson = (await prepRes.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    storagePath?: string;
    mimeType?: string;
    supabaseTusEnabled?: boolean;
    bucketMaxBytes?: number | null;
  } | null;

  if (!prepRes.ok || !prepJson?.ok || !prepJson.storagePath) {
    throw new Error(prepJson?.error || "You are not authorized to upload videos to this course.");
  }

  const storagePath = prepJson.storagePath;
  const resolvedMime = prepJson.mimeType || check.mimeType;
  const live = getLiveSupabaseConfig(token);
  const withinBucketCap =
    typeof prepJson.bucketMaxBytes !== "number" ||
    prepJson.bucketMaxBytes <= 0 ||
    params.file.size <= prepJson.bucketMaxBytes;
  const canTrySupabaseTus = Boolean(live && prepJson.supabaseTusEnabled !== false && withinBucketCap);

  if (canTrySupabaseTus && live) {
    try {
      await uploadViaTusResumable({
        file: params.file,
        storagePath,
        mimeType: resolvedMime,
        token,
        supabaseUrl: live.url,
        anonKey: live.anonKey,
        onProgress: params.onProgress,
        signal: params.signal,
      });
      return {
        storagePath,
        videoRef: toStoredCourseVideoRef(storagePath),
        fileSize: params.file.size,
        mimeType: resolvedMime,
      };
    } catch (err) {
      if (params.signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        throw err;
      }
      // Supabase direct TUS upload failed (e.g. bucket missing, RLS policy, or tier file cap):
      // reset progress and seamlessly fall back to authenticated 5 MB chunked server upload.
      params.onProgress?.({ loaded: 0, total: params.file.size, percent: 0 });
    }
  }

  return uploadViaChunkedServer({
    file: params.file,
    courseId: params.courseId,
    storagePath,
    mimeType: resolvedMime,
    lessonPosition: params.lessonPosition,
    token,
    onProgress: params.onProgress,
    signal: params.signal,
  });
}

export async function syncCourseDurationHours(courseId: string): Promise<number> {
  if (!courseId) return 0;
  try {
    const { data: lessonRows, error: lErr } = await supabase
      .from("lessons")
      .select("duration_minutes")
      .eq("course_id", courseId);
    if (lErr || !lessonRows) return 0;

    const totalMinutes = lessonRows.reduce(
      (sum, row) => sum + Math.max(0, Number(row.duration_minutes ?? 0)),
      0,
    );
    const durationHours = totalMinutes >= 60 ? Math.round(totalMinutes / 60) : 0;
    await supabase.from("courses").update({ duration_hours: durationHours }).eq("id", courseId);
    return durationHours;
  } catch {
    return 0;
  }
}

export async function attachUploadedVideoToCourse(params: {
  courseId: string;
  courseStatus?: "draft" | "published" | "archived" | undefined;
  courseInstructorId?: string | null | undefined;
  file: File;
  lessonTitle: string;
  lessonDescription?: string;
  moduleTitle?: string;
  position: number;
  durationSeconds: number | null;
  published?: boolean;
  isFreePreview?: boolean | null;
  onProgress?: ((p: VideoUploadProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
}): Promise<{ lessonId: string; storagePath: string }> {
  const uploaded = await uploadVideoFileToStorage({
    courseId: params.courseId,
    file: params.file,
    lessonPosition: params.position,
    onProgress: params.onProgress,
    signal: params.signal,
  });

  const durationMinutes =
    params.durationSeconds && params.durationSeconds > 0
      ? Math.max(1, Math.round(params.durationSeconds / 60))
      : 1;

  try {
    const { data: createdLesson, error: lessonErr } = await supabase
      .from("lessons")
      .insert({
        course_id: params.courseId,
        title: params.lessonTitle.trim(),
        description: params.lessonDescription?.trim() || null,
        position: params.position,
        duration_minutes: durationMinutes,
      })
      .select("id")
      .single();

    if (lessonErr || !createdLesson?.id) {
      throw new Error(lessonErr?.message || "Could not create lesson record.");
    }

    const { error: mediaErr } = await supabase.from("lesson_media").insert({
      lesson_id: createdLesson.id,
      video_url: uploaded.videoRef,
    });

    if (mediaErr) {
      await supabase.from("lessons").delete().eq("id", createdLesson.id);
      throw new Error(mediaErr.message || "Could not save lesson video reference.");
    }

    const token = await getVideoAuthToken();
    const metaRes = await fetch("/api/course-videos/metadata", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        courseId: params.courseId,
        lessonId: createdLesson.id,
        lessonTitle: params.lessonTitle.trim(),
        moduleTitle: params.moduleTitle?.trim() || "",
        originalFilename: params.file.name,
        storagePath: uploaded.storagePath,
        fileSize: uploaded.fileSize,
        mimeType: uploaded.mimeType,
        durationSeconds: params.durationSeconds,
        position: params.position,
        published: params.published ?? true,
        isFreePreview: params.isFreePreview ?? null,
        courseStatus: params.courseStatus,
        courseInstructorId: params.courseInstructorId,
      }),
    });

    if (!metaRes.ok) {
      const errJson = (await metaRes.json().catch(() => null)) as { error?: string } | null;
      await supabase.from("lesson_media").delete().eq("lesson_id", createdLesson.id);
      await supabase.from("lessons").delete().eq("id", createdLesson.id);
      throw new Error(errJson?.error || "Could not store video metadata.");
    }

    await syncCourseDurationHours(params.courseId);

    return { lessonId: createdLesson.id, storagePath: uploaded.storagePath };
  } catch (err) {
    await cleanupOrphanedVideoObject(uploaded.storagePath);
    throw err;
  }
}

export async function replaceLessonVideoFile(params: {
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  position: number;
  file: File;
  durationSeconds: number | null;
  oldStoragePath?: string | null;
  onProgress?: ((p: VideoUploadProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
}): Promise<{ storagePath: string }> {
  const uploaded = await uploadVideoFileToStorage({
    courseId: params.courseId,
    file: params.file,
    lessonPosition: params.position,
    onProgress: params.onProgress,
    signal: params.signal,
  });

  try {
    const { data: existingMedia } = await supabase
      .from("lesson_media")
      .select("lesson_id")
      .eq("lesson_id", params.lessonId)
      .maybeSingle();

    const mediaResult = existingMedia
      ? await supabase
          .from("lesson_media")
          .update({ video_url: uploaded.videoRef })
          .eq("lesson_id", params.lessonId)
      : await supabase.from("lesson_media").insert({
          lesson_id: params.lessonId,
          video_url: uploaded.videoRef,
        });

    if (mediaResult.error) {
      throw new Error(mediaResult.error.message);
    }

    if (params.durationSeconds && params.durationSeconds > 0) {
      await supabase
        .from("lessons")
        .update({ duration_minutes: Math.max(1, Math.round(params.durationSeconds / 60)) })
        .eq("id", params.lessonId);
    }

    const token = await getVideoAuthToken();
    const metaRes = await fetch("/api/course-videos/metadata", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: "update",
        courseId: params.courseId,
        lessonId: params.lessonId,
        lessonTitle: params.lessonTitle,
        originalFilename: params.file.name,
        storagePath: uploaded.storagePath,
        fileSize: uploaded.fileSize,
        mimeType: uploaded.mimeType,
        durationSeconds: params.durationSeconds,
        position: params.position,
      }),
    });

    if (!metaRes.ok) {
      const errJson = (await metaRes.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errJson?.error || "Could not update video metadata.");
    }

    // Delete old video ONLY after new upload and DB/metadata save succeeded
    if (params.oldStoragePath && params.oldStoragePath !== uploaded.storagePath) {
      await cleanupOrphanedVideoObject(params.oldStoragePath);
    }

    await syncCourseDurationHours(params.courseId);

    return { storagePath: uploaded.storagePath };
  } catch (err) {
    await cleanupOrphanedVideoObject(uploaded.storagePath);
    throw err;
  }
}

export async function fetchCourseVideoMetadata(
  courseId: string,
): Promise<CourseVideoMetadataItem[]> {
  const token = await getVideoAuthToken();
  const res = await fetch(`/api/course-videos/metadata?courseId=${encodeURIComponent(courseId)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as { items?: CourseVideoMetadataItem[] } | null;
  return data?.items ?? [];
}

export async function updateLessonVideoMetadata(
  payload: Record<string, unknown>,
): Promise<void> {
  const token = await getVideoAuthToken();
  const res = await fetch("/api/course-videos/metadata", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(err?.error || "Could not update lesson metadata.");
  }
}

export async function deleteCourseLessonAndVideo(params: {
  courseId: string;
  lessonId: string;
}): Promise<void> {
  await supabase.from("lesson_media").delete().eq("lesson_id", params.lessonId);
  const { error } = await supabase.from("lessons").delete().eq("id", params.lessonId);
  if (error) throw new Error(error.message);

  const token = await getVideoAuthToken();
  await fetch(
    `/api/course-videos/metadata?lessonId=${encodeURIComponent(params.lessonId)}&courseId=${encodeURIComponent(
      params.courseId,
    )}`,
    {
      method: "DELETE",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  ).catch(() => {});

  await syncCourseDurationHours(params.courseId);
}

export async function reorderCourseLessons(params: {
  courseId: string;
  orderedLessonIds: string[];
}): Promise<void> {
  for (let i = 0; i < params.orderedLessonIds.length; i += 1) {
    const lessonId = params.orderedLessonIds[i]!;
    const { error } = await supabase
      .from("lessons")
      .update({ position: i + 1 })
      .eq("id", lessonId);
    if (error) throw new Error(error.message);
  }

  await updateLessonVideoMetadata({
    action: "reorder",
    courseId: params.courseId,
    orderedLessonIds: params.orderedLessonIds,
  });
}

export async function fetchAuthorizedLessonPlaybackUrl(params: {
  lessonId: string;
  courseId?: string | null | undefined;
}): Promise<{
  url: string;
  expiresIn: number | null;
  mimeType: string;
  durationSeconds: number | null;
}> {
  const token = await getVideoAuthToken();
  if (!token) {
    throw new Error("Sign in required to watch lesson videos.");
  }

  const qs = new URLSearchParams({ lessonId: params.lessonId });
  if (params.courseId) qs.set("courseId", params.courseId);

  const res = await fetch(`/api/course-videos/play?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    url?: string;
    expiresIn?: number | null;
    mimeType?: string;
    durationSeconds?: number | null;
  } | null;

  if (!res.ok || !data?.ok || !data.url) {
    throw new Error(data?.error || "You do not have access to play this lesson video.");
  }

  return {
    url: data.url,
    expiresIn: data.expiresIn ?? null,
    mimeType: data.mimeType || "video/mp4",
    durationSeconds: data.durationSeconds ?? null,
  };
}
