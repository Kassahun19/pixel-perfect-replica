import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { createMockSupabaseClient } from "@/integrations/supabase/mock";
import { usePaymentsData } from "@/components/dashboard/PaymentsManager";
import {
  buildCourseVideoStoragePath,
  formatDurationClock,
  formatVideoBytes,
  parseStoredCourseVideoPath,
  sanitizeVideoFilename,
  toStoredCourseVideoRef,
  validateVideoFile,
} from "@/lib/course-videos/utils";
import {
  appendVideoChunkToLocalStorage,
  authorizeAndResolvePlaybackUrl,
  authorizeCourseVideoManager,
  cleanupPartialVideoChunks,
  clearVideoMetaCacheForTests,
  createSignedLocalStreamUrl,
  deleteStoredCourseVideo,
  deleteVideoMetadataByLesson,
  getVideoMetadataByLesson,
  listVideoMetadataForCourse,
  parseByteRange,
  patchVideoMetadata,
  readLocalVideoChunk,
  reorderVideoMetadata,
  resolveSafeLocalVideoPath,
  saveVideoBufferToLocalStorage,
  streamVideoToLocalStorage,
  upsertVideoMetadata,
  verifyVideoStreamToken,
} from "@/lib/course-videos/store.server";
import { uploadVideoFileToStorage } from "@/lib/course-videos/api";
import { VideoPlayer } from "@/components/dashboard/VideoPlayer";

const createdStoragePaths: string[] = [];
const createdLessonMetaIds: string[] = [];

function makeBearerRequest(userId: string | null, url = "http://localhost:3000/api/test"): Request {
  const headers = new Headers();
  if (userId) {
    headers.set("Authorization", `Bearer mock.${Buffer.from(userId, "utf8").toString("base64")}.token`);
  }
  return new Request(url, { headers });
}

describe("Course Video Utilities, Validation & Path Organization", () => {
  it("accepts supported educational video formats and rejects invalid files or oversized uploads", () => {
    expect(validateVideoFile({ name: "intro.mp4", type: "video/mp4", size: 1024 * 1024 })).toMatchObject({
      valid: true,
      mimeType: "video/mp4",
      formatLabel: "MP4",
    });
    expect(validateVideoFile({ name: "lecture.webm", type: "video/webm", size: 2048 })).toMatchObject({
      valid: true,
      mimeType: "video/webm",
      formatLabel: "WEBM",
    });
    expect(validateVideoFile({ name: "demo.mov", type: "video/quicktime", size: 4096 })).toMatchObject({
      valid: true,
      mimeType: "video/quicktime",
      formatLabel: "MOV",
    });
    const mkv = validateVideoFile({ name: "clip.mkv", type: "video/x-matroska", size: 4096 });
    expect(mkv.valid).toBe(true);
    if (mkv.valid) {
      expect(mkv.compatibilityNotice).toMatch(/MP4/i);
    }

    expect(validateVideoFile({ name: "empty.mp4", type: "video/mp4", size: 0 })).toMatchObject({
      valid: false,
    });
    expect(validateVideoFile({ name: "syllabus.pdf", type: "application/pdf", size: 5000 })).toMatchObject({
      valid: false,
    });
    expect(validateVideoFile({ name: "malware.exe", type: "application/x-msdownload", size: 5000 })).toMatchObject({
      valid: false,
    });
    expect(
      validateVideoFile({ name: "huge.mp4", type: "video/mp4", size: 600 * 1024 * 1024 }, 500 * 1024 * 1024),
    ).toMatchObject({
      valid: false,
    });
  });

  it("sanitizes filenames and builds organized course/lesson storage paths without traversal", () => {
    expect(sanitizeVideoFilename("../../Intro Lesson #1 (Amharic አማርኛ).MP4")).toBe(
      "Intro-Lesson-1-Amharic.mp4",
    );
    expect(sanitizeVideoFilename("ትምህርት.webm")).toBe("video.webm");

    const path1 = buildCourseVideoStoragePath(
      "22222222-2222-4222-8222-222222222201",
      1,
      "Introduction to AI.mp4",
      "tok123",
    );
    expect(path1).toBe("22222222-2222-4222-8222-222222222201/lesson-001-tok123-Introduction-to-AI.mp4");

    const ref = toStoredCourseVideoRef(path1);
    expect(ref.startsWith("ezana-video://")).toBe(true);
    expect(parseStoredCourseVideoPath(ref)).toBe(path1);
    expect(parseStoredCourseVideoPath("ezana-video://../escape/evil.mp4")).toBeNull();
    expect(parseStoredCourseVideoPath("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();

    expect(() => resolveSafeLocalVideoPath("../outside.mp4")).toThrow();
    expect(() => resolveSafeLocalVideoPath("bad/../file.mp4")).toThrow();
    expect(formatVideoBytes(1536 * 1024)).toBe("1.5 MB");
    expect(formatDurationClock(125)).toBe("2:05");
  });
});

describe("Course Video Server Storage, Authorization & Signed Range Streaming", () => {
  beforeEach(() => {
    clearVideoMetaCacheForTests();
  });

  afterEach(async () => {
    for (const lessonId of createdLessonMetaIds.splice(0)) {
      deleteVideoMetadataByLesson(lessonId);
    }
    for (const sp of createdStoragePaths.splice(0)) {
      await deleteStoredCourseVideo(sp).catch(() => {});
    }
    vi.restoreAllMocks();
  });

  it("enforces Owner/Admin/assigned Instructor upload access and denies Students and foreign Instructors", async () => {
    const sb = createMockSupabaseClient();
    const ownerRes = await sb.auth.signUp({
      email: "video-owner@ezanaacademy.et",
      password: "Password123!",
    });
    const ownerId = ownerRes.data.user!.id;

    const studentId = "stu_test_00000001";
    const instructorAId = "inst_test_0000001";
    const instructorBId = "inst_test_0000002";

    await sb.from("user_roles").insert([
      { user_id: studentId, role: "student" },
      { user_id: instructorAId, role: "instructor" },
      { user_id: instructorBId, role: "instructor" },
    ]);

    const courseInsert = await sb
      .from("courses")
      .insert({
        title: "Video Authorization Course",
        slug: "video-auth-course",
        short_description: "Testing role access",
        description: "Testing upload permissions",
        level: "Beginner",
        duration_hours: 2,
        status: "published",
        instructor_id: instructorAId,
      })
      .select("id")
      .single();
    const courseId = courseInsert.data!.id;

    // Anonymous rejected (401)
    const anonCheck = await authorizeCourseVideoManager(makeBearerRequest(null), {
      courseId,
      supabaseOverride: sb,
    });
    expect(anonCheck.ok).toBe(false);
    if (!anonCheck.ok) expect(anonCheck.response.status).toBe(401);

    // Student rejected (403)
    const studentCheck = await authorizeCourseVideoManager(makeBearerRequest(studentId), {
      courseId,
      supabaseOverride: sb,
    });
    expect(studentCheck.ok).toBe(false);
    if (!studentCheck.ok) expect(studentCheck.response.status).toBe(403);

    // Owner allowed
    const ownerCheck = await authorizeCourseVideoManager(makeBearerRequest(ownerId), {
      courseId,
      supabaseOverride: sb,
    });
    expect(ownerCheck.ok).toBe(true);

    // Assigned Instructor allowed
    const instACheck = await authorizeCourseVideoManager(makeBearerRequest(instructorAId), {
      courseId,
      supabaseOverride: sb,
    });
    expect(instACheck.ok).toBe(true);

    // Different Instructor rejected (403)
    const instBCheck = await authorizeCourseVideoManager(makeBearerRequest(instructorBId), {
      courseId,
      supabaseOverride: sb,
    });
    expect(instBCheck.ok).toBe(false);
    if (!instBCheck.ok) expect(instBCheck.response.status).toBe(403);
  });

  it("streams video files to disk, verifies signed stream URLs, and serves HTTP 206 byte ranges", async () => {
    const courseId = "course_stream_00001";
    const storagePath = buildCourseVideoStoragePath(courseId, 1, "Range Demo.mp4", "rng01");
    createdStoragePaths.push(storagePath);

    const payloadBytes = Buffer.from("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ", "utf8");
    const webStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(payloadBytes.subarray(0, 12)));
        controller.enqueue(new Uint8Array(payloadBytes.subarray(12)));
        controller.close();
      },
    });

    const written = await streamVideoToLocalStorage({
      storagePath,
      stream: webStream,
    });
    expect(written).toBe(payloadBytes.byteLength);

    const signed = createSignedLocalStreamUrl({
      storagePath,
      userId: "stu_range_0001",
      ttlSeconds: 300,
    });
    const parsedUrl = new URL(`http://localhost:3000${signed.url}`);
    expect(
      verifyVideoStreamToken({
        storagePath,
        userId: parsedUrl.searchParams.get("uid")!,
        expiresAt: Number(parsedUrl.searchParams.get("exp")),
        token: parsedUrl.searchParams.get("token")!,
      }),
    ).toBe(true);
    expect(
      verifyVideoStreamToken({
        storagePath,
        userId: "other_user",
        expiresAt: Number(parsedUrl.searchParams.get("exp")),
        token: parsedUrl.searchParams.get("token")!,
      }),
    ).toBe(false);

    expect(parseByteRange("bytes=0-9", payloadBytes.byteLength)).toEqual({ start: 0, end: 9 });
    expect(parseByteRange("bytes=100-200", payloadBytes.byteLength)).toBeNull();

    const chunk = readLocalVideoChunk(storagePath, "bytes=10-15");
    expect(chunk.status).toBe(206);
    if (chunk.status === 206) {
      expect(Buffer.from(chunk.bytes).toString("utf8")).toBe("ABCDEF");
      expect(chunk.totalSize).toBe(payloadBytes.byteLength);
    }

    const unsatisfiable = readLocalVideoChunk(storagePath, "bytes=999-1005");
    expect(unsatisfiable.status).toBe(416);

    await deleteStoredCourseVideo(storagePath);
    expect(fs.existsSync(resolveSafeLocalVideoPath(storagePath))).toBe(false);
  });

  it("assembles multi-chunk uploads atomically, enforces maxBytes, and cleans up partial files", async () => {
    const courseId = "course_chunk_00001";
    const storagePath = buildCourseVideoStoragePath(courseId, 2, "Chunked Lecture.mp4", "chk01");
    createdStoragePaths.push(storagePath);

    const chunk1 = Buffer.from("CHUNK_ONE_");
    const chunk2 = Buffer.from("CHUNK_TWO_");
    const chunk3 = Buffer.from("CHUNK_THREE");
    const expected = Buffer.concat([chunk1, chunk2, chunk3]);

    const res1 = await appendVideoChunkToLocalStorage({
      storagePath,
      uploadId: "upload_session_01",
      chunkIndex: 0,
      totalChunks: 3,
      chunkBytes: new Uint8Array(chunk1),
      maxBytes: 1024 * 1024,
    });
    expect(res1.completed).toBe(false);
    expect(res1.totalBytes).toBe(chunk1.byteLength);

    const res2 = await appendVideoChunkToLocalStorage({
      storagePath,
      uploadId: "upload_session_01",
      chunkIndex: 1,
      totalChunks: 3,
      chunkBytes: new Uint8Array(chunk2),
      maxBytes: 1024 * 1024,
    });
    expect(res2.completed).toBe(false);
    expect(res2.totalBytes).toBe(chunk1.byteLength + chunk2.byteLength);

    const res3 = await appendVideoChunkToLocalStorage({
      storagePath,
      uploadId: "upload_session_01",
      chunkIndex: 2,
      totalChunks: 3,
      chunkBytes: new Uint8Array(chunk3),
      maxBytes: 1024 * 1024,
    });
    expect(res3.completed).toBe(true);
    expect(res3.totalBytes).toBe(expected.byteLength);

    const assembled = fs.readFileSync(resolveSafeLocalVideoPath(storagePath));
    expect(assembled.equals(expected)).toBe(true);

    // Reject oversized cumulative chunks and remove temp part file
    const tempPath = buildCourseVideoStoragePath(courseId, 3, "Too Big.mp4", "chk02");
    createdStoragePaths.push(tempPath);
    await appendVideoChunkToLocalStorage({
      storagePath: tempPath,
      uploadId: "upload_session_02",
      chunkIndex: 0,
      totalChunks: 2,
      chunkBytes: new Uint8Array(Buffer.alloc(20, 65)),
      maxBytes: 30,
    });
    await expect(
      appendVideoChunkToLocalStorage({
        storagePath: tempPath,
        uploadId: "upload_session_02",
        chunkIndex: 1,
        totalChunks: 2,
        chunkBytes: new Uint8Array(Buffer.alloc(20, 66)),
        maxBytes: 30,
      }),
    ).rejects.toThrow(/maximum file size limit/i);

    cleanupPartialVideoChunks(tempPath);
    expect(fs.existsSync(resolveSafeLocalVideoPath(tempPath))).toBe(false);
  });

  it("falls back to chunked server upload when direct Supabase bucket upload is unavailable", async () => {
    const courseId = "course_fallback_001";
    const storagePath = `${courseId}/lesson-001-fb-demo.mp4`;
    const file = new File([new Uint8Array(1024)], "Basics of HTML- Part I.mp4", {
      type: "video/mp4",
    });

    const originalFetch = globalThis.fetch;
    const originalXhr = globalThis.XMLHttpRequest;

    const sentChunkModes: string[] = [];

    class MockXMLHttpRequest {
      upload: { onprogress?: ((ev: ProgressEvent) => void) | null } = {};
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      status = 200;
      responseText = "";
      private headers: Record<string, string> = {};

      open() {}
      setRequestHeader(key: string, val: string) {
        this.headers[key.toLowerCase()] = val;
      }
      abort() {
        this.onabort?.();
      }
      send(body: Blob) {
        sentChunkModes.push(this.headers["x-upload-mode"] ?? "");
        this.upload.onprogress?.({
          lengthComputable: true,
          loaded: body.size,
          total: body.size,
        } as ProgressEvent);
        this.responseText = JSON.stringify({
          ok: true,
          completed: true,
          storagePath,
          videoRef: toStoredCourseVideoRef(storagePath),
          fileSize: file.size,
          mimeType: "video/mp4",
        });
        this.onload?.();
      }
    }

    vi.stubGlobal("XMLHttpRequest", MockXMLHttpRequest);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/course-videos/upload")) {
          return new Response(
            JSON.stringify({
              ok: true,
              storagePath,
              mimeType: "video/mp4",
              supabaseTusEnabled: false,
              bucketMaxBytes: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return originalFetch(input);
      }),
    );

    try {
      const progressEvents: number[] = [];
      const res = await uploadVideoFileToStorage({
        courseId,
        file,
        lessonPosition: 1,
        onProgress: (p) => progressEvents.push(p.percent),
      });

      expect(res.storagePath).toBe(storagePath);
      expect(res.videoRef).toBe(toStoredCourseVideoRef(storagePath));
      expect(sentChunkModes).toEqual(["chunk"]);
      expect(progressEvents[progressEvents.length - 1]).toBe(100);
    } finally {
      vi.stubGlobal("XMLHttpRequest", originalXhr);
      vi.stubGlobal("fetch", originalFetch);
    }
  });

  it("enforces enrollment/payment unlock & published state when issuing playback URLs", async () => {
    const sb = createMockSupabaseClient();
    const ownerRes = await sb.auth.signUp({
      email: "playback-owner@ezanaacademy.et",
      password: "Password123!",
    });
    const ownerId = ownerRes.data.user!.id;
    const paidStudentId = "stu_paid_0000001";
    const unpaidStudentId = "stu_free_0000002";

    await sb.from("user_roles").insert([
      { user_id: paidStudentId, role: "student" },
      { user_id: unpaidStudentId, role: "student" },
    ]);

    const { data: course } = await sb
      .from("courses")
      .insert({
        title: "Streaming Access Course",
        slug: "streaming-access-course",
        short_description: "Access rules check",
        description: "Full access rules check",
        level: "Intermediate",
        duration_hours: 3,
        status: "published",
        instructor_id: ownerId,
      })
      .select("id")
      .single();
    const courseId = course!.id;

    // Create 6 lessons: lesson 1 is free, lesson 6 requires approved payment
    const lessonIds: string[] = [];
    for (let pos = 1; pos <= 6; pos += 1) {
      const { data: l } = await sb
        .from("lessons")
        .insert({
          course_id: courseId,
          title: `Lesson ${pos}`,
          position: pos,
          duration_minutes: 10,
        })
        .select("id")
        .single();
      lessonIds.push(l!.id);
    }

    const freeLessonId = lessonIds[0]!;
    const paidLessonId = lessonIds[5]!;

    const freePath = buildCourseVideoStoragePath(courseId, 1, "free.mp4", "f1");
    const paidPath = buildCourseVideoStoragePath(courseId, 6, "paid.mp4", "p6");
    createdStoragePaths.push(freePath, paidPath);
    await saveVideoBufferToLocalStorage({ storagePath: freePath, bytes: Buffer.from("FREE_MP4") });
    await saveVideoBufferToLocalStorage({ storagePath: paidPath, bytes: Buffer.from("PAID_MP4") });

    await sb.from("lesson_media").insert([
      { lesson_id: freeLessonId, video_url: toStoredCourseVideoRef(freePath) },
      { lesson_id: paidLessonId, video_url: toStoredCourseVideoRef(paidPath) },
    ]);

    const now = new Date().toISOString();
    createdLessonMetaIds.push(freeLessonId, paidLessonId);
    upsertVideoMetadata({
      id: "vid_free_1",
      courseId,
      lessonId: freeLessonId,
      lessonTitle: "Lesson 1",
      moduleTitle: "Module 1: Intro",
      originalFilename: "free.mp4",
      storagePath: freePath,
      fileSize: 8,
      mimeType: "video/mp4",
      durationSeconds: 120,
      position: 1,
      uploadedBy: ownerId,
      uploadedAt: now,
      published: true,
      isFreePreview: null,
      courseStatus: "published",
      createdAt: now,
      updatedAt: now,
    });
    upsertVideoMetadata({
      id: "vid_paid_6",
      courseId,
      lessonId: paidLessonId,
      lessonTitle: "Lesson 6",
      moduleTitle: "Module 2: Pro",
      originalFilename: "paid.mp4",
      storagePath: paidPath,
      fileSize: 8,
      mimeType: "video/mp4",
      durationSeconds: 300,
      position: 6,
      uploadedBy: ownerId,
      uploadedAt: now,
      published: true,
      isFreePreview: null,
      courseStatus: "published",
      createdAt: now,
      updatedAt: now,
    });

    // Approve payment for paidStudentId only
    await sb.from("payments").insert({
      user_id: paidStudentId,
      course_id: courseId,
      amount: 1000,
      currency: "ETB",
      method: "Telebirr",
      reference: "FT-VIDEO-001",
      status: "approved",
    });

    // 1. Signed-out rejected (401)
    const anonPlay = await authorizeAndResolvePlaybackUrl(makeBearerRequest(null), {
      lessonId: freeLessonId,
      courseId,
      supabaseOverride: sb,
    });
    expect(anonPlay.ok).toBe(false);
    if (!anonPlay.ok) expect(anonPlay.response.status).toBe(401);

    // 2. Unpaid student CAN watch free lesson 1
    const unpaidFree = await authorizeAndResolvePlaybackUrl(makeBearerRequest(unpaidStudentId), {
      lessonId: freeLessonId,
      courseId,
      supabaseOverride: sb,
    });
    expect(unpaidFree.ok).toBe(true);

    // 3. Unpaid student CANNOT watch paid lesson 6 (403)
    const unpaidPaid = await authorizeAndResolvePlaybackUrl(makeBearerRequest(unpaidStudentId), {
      lessonId: paidLessonId,
      courseId,
      supabaseOverride: sb,
    });
    expect(unpaidPaid.ok).toBe(false);
    if (!unpaidPaid.ok) expect(unpaidPaid.response.status).toBe(403);

    // 4. Paid & approved student CAN watch paid lesson 6 with signed stream URL
    const paidPlay = await authorizeAndResolvePlaybackUrl(makeBearerRequest(paidStudentId), {
      lessonId: paidLessonId,
      courseId,
      supabaseOverride: sb,
    });
    expect(paidPlay.ok).toBe(true);
    if (paidPlay.ok) {
      expect(paidPlay.url).toContain(`/api/course-videos/stream/${paidPath}`);
      expect(paidPlay.url).toContain("token=");
      expect(paidPlay.expiresIn).toBe(1800);
    }

    // 5. Unpublished lesson blocked for paid student (403) but allowed for Owner
    patchVideoMetadata(paidLessonId, { published: false });
    const studentUnpublished = await authorizeAndResolvePlaybackUrl(makeBearerRequest(paidStudentId), {
      lessonId: paidLessonId,
      courseId,
      supabaseOverride: sb,
    });
    expect(studentUnpublished.ok).toBe(false);
    if (!studentUnpublished.ok) expect(studentUnpublished.response.status).toBe(403);

    const ownerUnpublished = await authorizeAndResolvePlaybackUrl(makeBearerRequest(ownerId), {
      lessonId: paidLessonId,
      courseId,
      supabaseOverride: sb,
    });
    expect(ownerUnpublished.ok).toBe(true);
  });

  it("supports metadata reordering, module grouping, and safe metadata/file cleanup", async () => {
    const courseId = "course_reorder_001";
    const now = new Date().toISOString();
    const l1 = "lesson_reord_00001";
    const l2 = "lesson_reord_00002";
    createdLessonMetaIds.push(l1, l2);

    const p1 = buildCourseVideoStoragePath(courseId, 1, "one.mp4", "a1");
    const p2 = buildCourseVideoStoragePath(courseId, 2, "two.mp4", "b2");
    createdStoragePaths.push(p1, p2);
    await saveVideoBufferToLocalStorage({ storagePath: p1, bytes: Buffer.from("ONE") });
    await saveVideoBufferToLocalStorage({ storagePath: p2, bytes: Buffer.from("TWO") });

    upsertVideoMetadata({
      id: "v1",
      courseId,
      lessonId: l1,
      lessonTitle: "Lesson One",
      moduleTitle: "Module A",
      originalFilename: "one.mp4",
      storagePath: p1,
      fileSize: 3,
      mimeType: "video/mp4",
      durationSeconds: 60,
      position: 1,
      uploadedBy: "owner_1",
      uploadedAt: now,
      published: true,
      isFreePreview: true,
      createdAt: now,
      updatedAt: now,
    });
    upsertVideoMetadata({
      id: "v2",
      courseId,
      lessonId: l2,
      lessonTitle: "Lesson Two",
      moduleTitle: "Module B",
      originalFilename: "two.mp4",
      storagePath: p2,
      fileSize: 3,
      mimeType: "video/mp4",
      durationSeconds: 90,
      position: 2,
      uploadedBy: "owner_1",
      uploadedAt: now,
      published: true,
      isFreePreview: false,
      createdAt: now,
      updatedAt: now,
    });

    const reordered = reorderVideoMetadata(courseId, [l2, l1]);
    expect(reordered[0]?.lessonId).toBe(l2);
    expect(reordered[0]?.position).toBe(1);
    expect(reordered[1]?.lessonId).toBe(l1);
    expect(reordered[1]?.position).toBe(2);

    const removed = deleteVideoMetadataByLesson(l1);
    expect(removed?.storagePath).toBe(p1);
    expect(getVideoMetadataByLesson(l1)).toBeNull();
    expect(listVideoMetadataForCourse(courseId)).toHaveLength(1);
  });
});

describe("VideoPlayer HTML5 Streaming UI", () => {
  it("renders native HTML5 video with speed selector and buffering state", () => {
    const { container } = render(
      <VideoPlayer url="/api/course-videos/stream/course/lesson.mp4?exp=999&uid=u1&token=abc" title="AI Intro" />,
    );
    const videoEl = container.querySelector("video");
    expect(videoEl).not.toBeNull();
    expect(videoEl?.getAttribute("src")).toContain("/api/course-videos/stream/");
    expect(screen.getByLabelText("Video playback speed")).toBeInTheDocument();
  });
});

describe("PaymentsManager & usePaymentsData course lookup safety", () => {
  it("handles course lookup safely without throwing courses.map TypeError", async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    // Simulate corrupted/non-array cache data in courses queries
    qc.setQueryData(["public", "courses"], { unexpected: true });
    qc.setQueryData(["courses", "payment-lookup"], null);

    function Harness() {
      const { payments } = usePaymentsData(true, "99999999-9999-4999-8999-999999999901");
      return <div data-testid="payments-count">{payments.length}</div>;
    }

    render(
      <QueryClientProvider client={qc}>
        <Harness />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("payments-count")).toBeInTheDocument();
    });
  });
});
