import { createFileRoute } from "@tanstack/react-router";
import { authorizeResourceUpload, saveResourceFile } from "@/lib/resources/store.server";

export const Route = createFileRoute("/api/resources/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = await authorizeResourceUpload(request);
        if (!auth.ok) return auth.response;

        try {
          const contentTypeHeader = request.headers.get("content-type") ?? "";
          let filename = "";
          let fileType = "";
          let bytes: Buffer;

          if (contentTypeHeader.includes("multipart/form-data")) {
            const formData = await request.formData();
            const entry = formData.get("file");
            if (!(entry instanceof File)) {
              return Response.json({ error: "No file attached in request." }, { status: 400 });
            }
            filename = entry.name || "resource";
            fileType = entry.type || "";
            bytes = Buffer.from(await entry.arrayBuffer());
          } else {
            const rawName = request.headers.get("x-file-name") ?? "resource";
            filename = decodeURIComponent(rawName);
            fileType = contentTypeHeader;
            bytes = Buffer.from(await request.arrayBuffer());
          }

          const saved = await saveResourceFile({
            userId: auth.userId,
            filename,
            contentType: fileType,
            bytes,
          });

          return Response.json({ ok: true, ...saved }, { status: 200 });
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : "Could not upload resource file." },
            { status: 400 },
          );
        }
      },
    },
  },
});
