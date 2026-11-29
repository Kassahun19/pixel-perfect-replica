import fs from "node:fs";
import { createFileRoute } from "@tanstack/react-router";
import {
  createLocalVideoWebStream,
  parseByteRange,
  resolveSafeLocalVideoPath,
  verifyVideoStreamToken,
} from "@/lib/course-videos/store.server";
import { VALID_COURSE_VIDEO_PATH, contentTypeForVideoFilename } from "@/lib/course-videos/utils";

export const Route = createFileRoute("/api/course-videos/stream/$")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const storagePath = params._splat?.trim().replace(/^\/+/, "") ?? "";
        if (
          !storagePath ||
          storagePath.includes("..") ||
          !VALID_COURSE_VIDEO_PATH.test(storagePath)
        ) {
          return new Response("Not found", { status: 404 });
        }

        const url = new URL(request.url);
        const exp = Number(url.searchParams.get("exp") ?? "0");
        const uid = url.searchParams.get("uid")?.trim() ?? "";
        const token = url.searchParams.get("token")?.trim() ?? "";

        if (
          !uid ||
          !verifyVideoStreamToken({
            storagePath,
            userId: uid,
            expiresAt: exp,
            token,
          })
        ) {
          return new Response("Unauthorized or expired stream link.", { status: 403 });
        }

        const localPath = resolveSafeLocalVideoPath(storagePath);
        if (!fs.existsSync(localPath)) {
          return new Response("Not found", { status: 404 });
        }
        const stat = fs.statSync(localPath);
        if (!stat.isFile()) {
          return new Response("Not found", { status: 404 });
        }

        const totalSize = stat.size;
        const contentType = contentTypeForVideoFilename(storagePath);
        const rangeHeader = request.headers.get("range");

        if (rangeHeader) {
          const parsedRange = parseByteRange(rangeHeader, totalSize);
          if (!parsedRange) {
            return new Response("Requested Range Not Satisfiable", {
              status: 416,
              headers: {
                "Content-Range": `bytes */${totalSize}`,
                "Accept-Ranges": "bytes",
              },
            });
          }

          const opened = createLocalVideoWebStream(storagePath, parsedRange);
          if (!opened) return new Response("Not found", { status: 404 });

          const chunkLength = parsedRange.end - parsedRange.start + 1;
          return new Response(opened.stream, {
            status: 206,
            headers: {
              "Content-Type": contentType,
              "Content-Length": String(chunkLength),
              "Content-Range": `bytes ${parsedRange.start}-${parsedRange.end}/${totalSize}`,
              "Accept-Ranges": "bytes",
              "Content-Disposition": "inline",
              "X-Content-Type-Options": "nosniff",
              "Cache-Control": "private, max-age=300",
            },
          });
        }

        const opened = createLocalVideoWebStream(storagePath);
        if (!opened) return new Response("Not found", { status: 404 });

        return new Response(opened.stream, {
          status: 200,
          headers: {
            "Content-Type": contentType,
            "Content-Length": String(totalSize),
            "Accept-Ranges": "bytes",
            "Content-Disposition": "inline",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=300",
          },
        });
      },
    },
  },
});
