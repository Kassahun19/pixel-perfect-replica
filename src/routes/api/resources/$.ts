import { createFileRoute } from "@tanstack/react-router";
import { VALID_RESOURCE_PATH } from "@/lib/resource-utils";
import { readResourceFile } from "@/lib/resources/store.server";

export const Route = createFileRoute("/api/resources/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const resourcePath = params._splat?.trim().replace(/^\/+/, "") ?? "";
        if (!resourcePath || resourcePath.includes("..") || !VALID_RESOURCE_PATH.test(resourcePath)) {
          return new Response("Not found", { status: 404 });
        }

        const file = await readResourceFile(resourcePath);
        if (!file) {
          return new Response("Not found", { status: 404 });
        }

        const body =
          file.body instanceof Blob
            ? new Uint8Array(await file.body.arrayBuffer())
            : Uint8Array.from(file.body);
        return new Response(body, {
          status: 200,
          headers: {
            "Content-Type": file.contentType,
            "Content-Disposition": `inline; filename="${encodeURIComponent(file.filename)}"`,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=86400",
          },
        });
      },
    },
  },
});
