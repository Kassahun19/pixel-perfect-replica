import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  authenticateVideoRequest,
  authorizeCourseVideoManager,
  deleteStoredCourseVideo,
  deleteVideoMetadataByLesson,
  listVideoMetadataForCourse,
  patchVideoMetadata,
  reorderVideoMetadata,
  upsertVideoMetadata,
} from "@/lib/course-videos/store.server";
import { VALID_COURSE_VIDEO_PATH } from "@/lib/course-videos/utils";
import { recordServerAudit } from "@/lib/owner/store.server";

const upsertSchema = z.object({
  id: z.string().min(4).max(80).optional(),
  courseId: z.string().min(8).max(64),
  lessonId: z.string().min(8).max(64),
  lessonTitle: z.string().min(1).max(240),
  moduleTitle: z.string().max(180).optional().default(""),
  originalFilename: z.string().min(1).max(240),
  storagePath: z
    .string()
    .min(10)
    .max(300)
    .refine((v) => VALID_COURSE_VIDEO_PATH.test(v) && !v.includes(".."), "Invalid storagePath"),
  fileSize: z.number().nonnegative(),
  mimeType: z.string().min(1).max(120),
  durationSeconds: z.number().nonnegative().nullable().optional().default(null),
  position: z.number().int().min(1).max(10000),
  published: z.boolean().optional().default(true),
  isFreePreview: z.boolean().nullable().optional().default(null),
  courseStatus: z.enum(["draft", "published", "archived"]).optional(),
  courseInstructorId: z.string().nullable().optional(),
});

const patchSchema = z.union([
  z.object({
    action: z.literal("reorder"),
    courseId: z.string().min(8).max(64),
    orderedLessonIds: z.array(z.string().min(8).max(64)).min(1),
  }),
  z.object({
    action: z.literal("sync-course"),
    courseId: z.string().min(8).max(64),
    courseStatus: z.enum(["draft", "published", "archived"]).optional(),
    courseInstructorId: z.string().nullable().optional(),
  }),
  z.object({
    action: z.literal("update").optional(),
    courseId: z.string().min(8).max(64),
    lessonId: z.string().min(8).max(64),
    lessonTitle: z.string().min(1).max(240).optional(),
    moduleTitle: z.string().max(180).optional(),
    durationSeconds: z.number().nonnegative().nullable().optional(),
    position: z.number().int().min(1).max(10000).optional(),
    published: z.boolean().optional(),
    isFreePreview: z.boolean().nullable().optional(),
    storagePath: z.string().min(10).max(300).optional(),
    originalFilename: z.string().min(1).max(240).optional(),
    fileSize: z.number().nonnegative().optional(),
    mimeType: z.string().min(1).max(120).optional(),
  }),
]);

export const Route = createFileRoute("/api/course-videos/metadata")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const courseId = url.searchParams.get("courseId")?.trim() ?? "";
        if (!courseId || !/^[a-zA-Z0-9_-]{8,64}$/.test(courseId)) {
          return Response.json({ error: "Valid courseId query parameter required." }, { status: 400 });
        }

        const records = listVideoMetadataForCourse(courseId);
        const authRes = await authenticateVideoRequest(request);
        if (!authRes.ok) {
          // Public catalog view: expose only non-sensitive published curriculum grouping/visibility
          return Response.json(
            {
              items: records
                .filter((r) => r.published !== false)
                .map((r) => ({
                  lessonId: r.lessonId,
                  moduleTitle: r.moduleTitle,
                  published: r.published,
                  isFreePreview: r.isFreePreview,
                  durationSeconds: r.durationSeconds,
                  position: r.position,
                })),
            },
            { status: 200, headers: { "Cache-Control": "no-store" } },
          );
        }

        const roles = authRes.auth.roles;
        const isManager =
          roles.includes("owner") || roles.includes("admin") || roles.includes("instructor");
        if (isManager) {
          return Response.json(
            { items: records },
            { status: 200, headers: { "Cache-Control": "no-store" } },
          );
        }

        return Response.json(
          {
            items: records
              .filter((r) => r.published !== false)
              .map((r) => ({
                lessonId: r.lessonId,
                moduleTitle: r.moduleTitle,
                published: r.published,
                isFreePreview: r.isFreePreview,
                durationSeconds: r.durationSeconds,
                position: r.position,
              })),
          },
          { status: 200, headers: { "Cache-Control": "no-store" } },
        );
      },

      POST: async ({ request }) => {
        const raw = await request.json().catch(() => null);
        const parsed = upsertSchema.safeParse(raw);
        if (!parsed.success) {
          return Response.json({ error: "Invalid video metadata payload." }, { status: 400 });
        }

        const auth = await authorizeCourseVideoManager(request, {
          courseId: parsed.data.courseId,
          action: "edit",
        });
        if (!auth.ok) return auth.response;

        const now = new Date().toISOString();
        const saved = upsertVideoMetadata({
          id: parsed.data.id ?? crypto.randomUUID(),
          courseId: parsed.data.courseId,
          lessonId: parsed.data.lessonId,
          lessonTitle: parsed.data.lessonTitle.trim(),
          moduleTitle: parsed.data.moduleTitle.trim(),
          originalFilename: parsed.data.originalFilename.trim(),
          storagePath: parsed.data.storagePath.trim(),
          fileSize: parsed.data.fileSize,
          mimeType: parsed.data.mimeType.trim(),
          durationSeconds: parsed.data.durationSeconds,
          position: parsed.data.position,
          uploadedBy: auth.auth.userId,
          uploadedAt: now,
          published: parsed.data.published,
          isFreePreview: parsed.data.isFreePreview,
          courseStatus: parsed.data.courseStatus,
          courseInstructorId:
            parsed.data.courseInstructorId ??
            (auth.auth.roles.includes("instructor") ? auth.auth.userId : null),
          createdAt: now,
          updatedAt: now,
        });

        await recordServerAudit(
          auth.auth.supabase as never,
          auth.auth.userId,
          "course_video_uploaded",
          "lesson_media",
          saved.lessonId,
          {
            courseId: saved.courseId,
            storagePath: saved.storagePath,
            fileSize: saved.fileSize,
          },
        );

        return Response.json({ ok: true, item: saved }, { status: 200 });
      },

      PATCH: async ({ request }) => {
        const raw = await request.json().catch(() => null);
        const parsed = patchSchema.safeParse(raw);
        if (!parsed.success) {
          return Response.json({ error: "Invalid video metadata update payload." }, { status: 400 });
        }

        const data = parsed.data;
        const auth = await authorizeCourseVideoManager(request, {
          courseId: data.courseId,
          action: "edit",
        });
        if (!auth.ok) return auth.response;

        if (data.action === "reorder") {
          const items = reorderVideoMetadata(data.courseId, data.orderedLessonIds);
          return Response.json({ ok: true, items }, { status: 200 });
        }

        if (data.action === "sync-course") {
          const existing = listVideoMetadataForCourse(data.courseId);
          for (const rec of existing) {
            patchVideoMetadata(rec.lessonId, {
              ...(data.courseStatus !== undefined ? { courseStatus: data.courseStatus } : {}),
              ...(data.courseInstructorId !== undefined
                ? { courseInstructorId: data.courseInstructorId }
                : {}),
            });
          }
          return Response.json(
            { ok: true, items: listVideoMetadataForCourse(data.courseId) },
            { status: 200 },
          );
        }

        if (data.storagePath && (!VALID_COURSE_VIDEO_PATH.test(data.storagePath) || data.storagePath.includes(".."))) {
          return Response.json({ error: "Invalid storagePath." }, { status: 400 });
        }

        const patch: Parameters<typeof patchVideoMetadata>[1] = {};
        if (data.lessonTitle !== undefined) patch.lessonTitle = data.lessonTitle.trim();
        if (data.moduleTitle !== undefined) patch.moduleTitle = data.moduleTitle.trim();
        if (data.durationSeconds !== undefined) patch.durationSeconds = data.durationSeconds;
        if (data.position !== undefined) patch.position = data.position;
        if (data.published !== undefined) patch.published = data.published;
        if (data.isFreePreview !== undefined) patch.isFreePreview = data.isFreePreview;
        if (data.storagePath !== undefined) patch.storagePath = data.storagePath.trim();
        if (data.originalFilename !== undefined)
          patch.originalFilename = data.originalFilename.trim();
        if (data.fileSize !== undefined) patch.fileSize = data.fileSize;
        if (data.mimeType !== undefined) patch.mimeType = data.mimeType.trim();

        const updated = patchVideoMetadata(data.lessonId, patch);
        if (!updated) {
          const now = new Date().toISOString();
          const created = upsertVideoMetadata({
            id: crypto.randomUUID(),
            courseId: data.courseId,
            lessonId: data.lessonId,
            lessonTitle: data.lessonTitle?.trim() || "Lesson",
            moduleTitle: data.moduleTitle?.trim() || "",
            originalFilename: data.originalFilename?.trim() || "lesson",
            storagePath: data.storagePath?.trim() || `${data.courseId}/external-lesson.mp4`,
            fileSize: data.fileSize ?? 0,
            mimeType: data.mimeType?.trim() || "video/mp4",
            durationSeconds: data.durationSeconds ?? null,
            position: data.position ?? 1,
            uploadedBy: auth.auth.userId,
            uploadedAt: now,
            published: data.published ?? true,
            isFreePreview: data.isFreePreview ?? null,
            createdAt: now,
            updatedAt: now,
          });
          return Response.json({ ok: true, item: created }, { status: 200 });
        }

        return Response.json({ ok: true, item: updated }, { status: 200 });
      },

      DELETE: async ({ request }) => {
        const url = new URL(request.url);
        const lessonId = url.searchParams.get("lessonId")?.trim() ?? "";
        const courseId = url.searchParams.get("courseId")?.trim() ?? "";
        if (!lessonId || !courseId) {
          return Response.json(
            { error: "lessonId and courseId query parameters are required." },
            { status: 400 },
          );
        }

        const auth = await authorizeCourseVideoManager(request, {
          courseId,
          action: "delete",
        });
        if (!auth.ok) return auth.response;

        const removed = deleteVideoMetadataByLesson(lessonId);
        if (removed?.storagePath && VALID_COURSE_VIDEO_PATH.test(removed.storagePath)) {
          await deleteStoredCourseVideo(removed.storagePath).catch(() => {});
        }

        return Response.json({ ok: true, deletedLessonId: lessonId }, { status: 200 });
      },
    },
  },
});
