import { createFileRoute } from "@tanstack/react-router";
import { authorizeAndResolvePlaybackUrl } from "@/lib/course-videos/store.server";

export const Route = createFileRoute("/api/course-videos/play")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const lessonId = url.searchParams.get("lessonId")?.trim() ?? "";
        const courseId = url.searchParams.get("courseId")?.trim() ?? null;

        if (!lessonId || !/^[a-zA-Z0-9_-]{8,64}$/.test(lessonId)) {
          return Response.json({ error: "Valid lessonId parameter required." }, { status: 400 });
        }

        const resolved = await authorizeAndResolvePlaybackUrl(request, {
          lessonId,
          courseId,
        });
        if (!resolved.ok) return resolved.response;

        return Response.json(
          {
            ok: true,
            url: resolved.url,
            expiresIn: resolved.expiresIn,
            mimeType: resolved.mimeType,
            durationSeconds: resolved.durationSeconds,
            moduleTitle: resolved.metadata?.moduleTitle ?? "",
            published: resolved.metadata?.published ?? true,
          },
          {
            status: 200,
            headers: { "Cache-Control": "no-store" },
          },
        );
      },
    },
  },
});
