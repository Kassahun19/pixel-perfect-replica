import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  appendVideoChunkToLocalStorage,
  authorizeCourseVideoManager,
  cleanupPartialVideoChunks,
  deleteStoredCourseVideo,
  ensureCourseVideosBucket,
  mirrorLocalVideoToSupabaseBucket,
  saveVideoBufferToLocalStorage,
  streamVideoToLocalStorage,
} from "@/lib/course-videos/store.server";
import {
  COURSE_VIDEOS_BUCKET,
  VALID_COURSE_VIDEO_PATH,
  buildCourseVideoStoragePath,
  getMaxCourseVideoBytes,
  toStoredCourseVideoRef,
  validateVideoFile,
} from "@/lib/course-videos/utils";

const prepareSchema = z.object({
  action: z.literal("prepare"),
  courseId: z.string().min(8).max(64),
  filename: z.string().min(1).max(220),
  mimeType: z.string().max(120).optional().default(""),
  fileSize: z.number().positive(),
  lessonPosition: z.number().int().min(1).max(10000).optional().default(1),
});

const deleteSchema = z.object({
  storagePath: z.string().min(10).max(300),
  uploadId: z.string().min(8).max(64).optional(),
});

export const Route = createFileRoute("/api/course-videos/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const contentTypeHeader = request.headers.get("content-type") ?? "";

        if (contentTypeHeader.includes("application/json")) {
          const raw = await request.json().catch(() => null);
          const parsed = prepareSchema.safeParse(raw);
          if (!parsed.success) {
            return Response.json(
              { error: "Invalid video upload preparation payload." },
              { status: 400 },
            );
          }

          const auth = await authorizeCourseVideoManager(request, {
            courseId: parsed.data.courseId,
            action: "edit",
          });
          if (!auth.ok) return auth.response;

          const check = validateVideoFile({
            name: parsed.data.filename,
            type: parsed.data.mimeType,
            size: parsed.data.fileSize,
          });
          if (!check.valid) {
            return Response.json({ error: check.error }, { status: 400 });
          }

          const bucketStatus = await ensureCourseVideosBucket();
          const storagePath = buildCourseVideoStoragePath(
            parsed.data.courseId,
            parsed.data.lessonPosition,
            parsed.data.filename,
          );

          return Response.json(
            {
              ok: true,
              bucket: COURSE_VIDEOS_BUCKET,
              storagePath,
              mimeType: check.mimeType,
              maxBytes: getMaxCourseVideoBytes(),
              supabaseTusEnabled: bucketStatus.ready,
              bucketMaxBytes: bucketStatus.maxFileSizeBytes,
              compatibilityNotice: check.compatibilityNotice ?? null,
            },
            { status: 200 },
          );
        }

        const courseIdHeader = request.headers.get("x-course-id")?.trim() ?? "";
        if (!courseIdHeader) {
          return Response.json({ error: "Missing x-course-id header." }, { status: 400 });
        }

        const auth = await authorizeCourseVideoManager(request, {
          courseId: courseIdHeader,
          action: "edit",
        });
        if (!auth.ok) return auth.response;

        let createdStoragePath: string | null = null;
        const uploadMode = request.headers.get("x-upload-mode")?.trim().toLowerCase() ?? "";
        const uploadIdHeader = request.headers.get("x-upload-id")?.trim() ?? "";

        try {
          const maxBytes = getMaxCourseVideoBytes();
          const declaredSize = Number(request.headers.get("content-length") ?? "0");
          const rawFilename = decodeURIComponent(
            request.headers.get("x-file-name") ?? "lesson-video.mp4",
          );
          const lessonPos = Math.max(
            1,
            Number(request.headers.get("x-lesson-position") ?? "1") || 1,
          );
          const requestedStoragePath = request.headers.get("x-storage-path")?.trim() ?? "";

          if (uploadMode === "chunk") {
            const chunkIndex = Number(request.headers.get("x-chunk-index") ?? "-1");
            const totalChunks = Number(request.headers.get("x-total-chunks") ?? "0");
            const declaredTotalSize = Number(request.headers.get("x-file-size") ?? "0");
            const fileMimeHeader = (
              request.headers.get("x-file-mime") ||
              contentTypeHeader.split(";")[0] ||
              ""
            ).trim();

            const check = validateVideoFile(
              {
                name: rawFilename,
                type: fileMimeHeader,
                size: declaredTotalSize > 0 ? declaredTotalSize : 1,
              },
              maxBytes,
            );
            if (!check.valid) {
              return Response.json({ error: check.error }, { status: 400 });
            }

            if (
              !requestedStoragePath ||
              !VALID_COURSE_VIDEO_PATH.test(requestedStoragePath) ||
              !requestedStoragePath.startsWith(`${courseIdHeader}/`)
            ) {
              return Response.json(
                { error: "Invalid or missing x-storage-path for chunked upload." },
                { status: 400 },
              );
            }

            createdStoragePath = requestedStoragePath;
            const chunkBytes = new Uint8Array(await request.arrayBuffer());
            const chunkResult = await appendVideoChunkToLocalStorage({
              storagePath: requestedStoragePath,
              uploadId: uploadIdHeader,
              chunkIndex,
              totalChunks,
              chunkBytes,
              maxBytes,
            });

            if (!chunkResult.completed) {
              return Response.json(
                {
                  ok: true,
                  completed: false,
                  chunkIndex,
                  bytesReceived: chunkResult.totalBytes,
                },
                { status: 200 },
              );
            }

            await mirrorLocalVideoToSupabaseBucket({
              storagePath: requestedStoragePath,
              mimeType: check.mimeType,
            });

            return Response.json(
              {
                ok: true,
                completed: true,
                bucket: COURSE_VIDEOS_BUCKET,
                storagePath: requestedStoragePath,
                videoRef: toStoredCourseVideoRef(requestedStoragePath),
                fileSize: chunkResult.totalBytes,
                mimeType: check.mimeType,
              },
              { status: 200 },
            );
          }

          if (contentTypeHeader.includes("multipart/form-data")) {
            const formData = await request.formData();
            const entry = formData.get("file");
            if (!(entry instanceof File)) {
              return Response.json({ error: "No video file attached in request." }, { status: 400 });
            }
            const check = validateVideoFile(
              { name: entry.name, type: entry.type, size: entry.size },
              maxBytes,
            );
            if (!check.valid) {
              return Response.json({ error: check.error }, { status: 400 });
            }

            const storagePath =
              requestedStoragePath &&
              VALID_COURSE_VIDEO_PATH.test(requestedStoragePath) &&
              requestedStoragePath.startsWith(`${courseIdHeader}/`)
                ? requestedStoragePath
                : buildCourseVideoStoragePath(courseIdHeader, lessonPos, entry.name);

            createdStoragePath = storagePath;
            const writtenBytes = await streamVideoToLocalStorage({
              storagePath,
              stream: entry.stream(),
              maxBytes,
            });
            await mirrorLocalVideoToSupabaseBucket({
              storagePath,
              mimeType: check.mimeType,
            });

            return Response.json(
              {
                ok: true,
                bucket: COURSE_VIDEOS_BUCKET,
                storagePath,
                videoRef: toStoredCourseVideoRef(storagePath),
                fileSize: writtenBytes,
                mimeType: check.mimeType,
              },
              { status: 200 },
            );
          }

          const check = validateVideoFile(
            {
              name: rawFilename,
              type: contentTypeHeader.split(";")[0]?.trim() ?? "",
              size: declaredSize > 0 ? declaredSize : 1,
            },
            maxBytes,
          );
          if (!check.valid) {
            return Response.json({ error: check.error }, { status: 400 });
          }

          const storagePath =
            requestedStoragePath &&
            VALID_COURSE_VIDEO_PATH.test(requestedStoragePath) &&
            requestedStoragePath.startsWith(`${courseIdHeader}/`)
              ? requestedStoragePath
              : buildCourseVideoStoragePath(courseIdHeader, lessonPos, rawFilename);

          createdStoragePath = storagePath;
          let writtenBytes: number;
          if (request.body) {
            writtenBytes = await streamVideoToLocalStorage({
              storagePath,
              stream: request.body,
              maxBytes,
            });
          } else {
            const buf = Buffer.from(await request.arrayBuffer());
            writtenBytes = await saveVideoBufferToLocalStorage({ storagePath, bytes: buf });
          }

          await mirrorLocalVideoToSupabaseBucket({
            storagePath,
            mimeType: check.mimeType,
          });

          return Response.json(
            {
              ok: true,
              bucket: COURSE_VIDEOS_BUCKET,
              storagePath,
              videoRef: toStoredCourseVideoRef(storagePath),
              fileSize: writtenBytes,
              mimeType: check.mimeType,
            },
            { status: 200 },
          );
        } catch (err) {
          if (createdStoragePath) {
            if (uploadMode === "chunk" && uploadIdHeader) {
              try {
                cleanupPartialVideoChunks(createdStoragePath, uploadIdHeader);
              } catch {
                // Ignore partial cleanup failure
              }
            } else {
              await deleteStoredCourseVideo(createdStoragePath).catch(() => {});
            }
          }
          return Response.json(
            { error: err instanceof Error ? err.message : "Could not upload video file." },
            { status: 400 },
          );
        }
      },

      DELETE: async ({ request }) => {
        const raw = await request.json().catch(() => null);
        const parsed = deleteSchema.safeParse(raw);
        if (!parsed.success) {
          return Response.json({ error: "Invalid storagePath payload." }, { status: 400 });
        }

        const storagePath = parsed.data.storagePath.trim().replace(/^\/+/, "");
        if (!VALID_COURSE_VIDEO_PATH.test(storagePath) || storagePath.includes("..")) {
          return Response.json({ error: "Invalid storage path." }, { status: 400 });
        }
        const courseId = storagePath.split("/")[0]!;

        const auth = await authorizeCourseVideoManager(request, {
          courseId,
          action: "edit",
        });
        if (!auth.ok) return auth.response;

        try {
          if (parsed.data.uploadId) {
            cleanupPartialVideoChunks(storagePath, parsed.data.uploadId);
          } else {
            await deleteStoredCourseVideo(storagePath);
          }
          return Response.json({ ok: true, deleted: storagePath }, { status: 200 });
        } catch (err) {
          return Response.json(
            { error: err instanceof Error ? err.message : "Could not delete video object." },
            { status: 400 },
          );
        }
      },
    },
  },
});
