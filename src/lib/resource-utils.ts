import type { ResourceType } from "@/lib/owner/types";

export const MAX_RESOURCE_FILE_BYTES = 50 * 1024 * 1024;
export const VALID_RESOURCE_PATH = /^[a-zA-Z0-9_-]{8,64}\/[a-zA-Z0-9._-]{1,180}$/;

/**
 * Automatically detects resource type from filename extension or URL string.
 */
export function detectResourceType(input: string): ResourceType {
  const clean = input.trim().toLowerCase().split("?")[0]!;
  if (/\.pdf$/i.test(clean)) return "pdf";
  if (/\.(ppt|pptx|odp|key)$/i.test(clean)) return "presentation";
  if (
    /\.(mp4|webm|mov|avi|mkv|flv|wmv)$/i.test(clean) ||
    /youtube\.com|youtu\.be|vimeo\.com/i.test(clean)
  ) {
    return "video";
  }
  if (
    /\.(doc|docx|xls|xlsx|csv|tsv|txt|rtf|odt|ods|zip|rar|7z|tar|gz|png|jpg|jpeg|webp|gif|svg)$/i.test(
      clean,
    )
  ) {
    return "document";
  }
  if (/^https?:\/\//i.test(input.trim())) return "link";
  return "document";
}

/**
 * Produces a safe ASCII storage filename while preserving a clean extension.
 * Non-ASCII names (e.g. Amharic) fall back to "resource.<ext>" instead of all underscores.
 */
export function sanitizeResourceFilename(originalName: string): string {
  const leaf = (originalName || "resource").split(/[/\\]/).pop() ?? "resource";
  const lastDot = leaf.lastIndexOf(".");
  const rawStem = lastDot > 0 ? leaf.slice(0, lastDot) : leaf;
  const rawExt = lastDot > 0 ? leaf.slice(lastDot + 1) : "";

  const cleanExt = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16);
  const cleanStem = rawStem
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "")
    .replace(/_+/g, "_")
    .slice(0, 80);

  const safeStem = cleanStem || "resource";
  return cleanExt ? `${safeStem}.${cleanExt}` : safeStem;
}

export function formatFileSizeLabel(bytes: number): string {
  const safeBytes = Math.max(0, bytes);
  const sizeKb = Math.max(1, Math.round(safeBytes / 1024));
  return sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
}

export function resourceFileUrl(storagePath: string): string {
  return `/api/resources/${storagePath.replace(/^\/+/, "")}`;
}

export function contentTypeForFilename(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".doc")) return "application/msword";
  if (lower.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (lower.endsWith(".xls")) return "application/vnd.ms-excel";
  if (lower.endsWith(".xlsx")) {
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  if (lower.endsWith(".csv")) return "text/csv; charset=utf-8";
  if (lower.endsWith(".tsv")) return "text/tab-separated-values; charset=utf-8";
  if (lower.endsWith(".ppt")) return "application/vnd.ms-powerpoint";
  if (lower.endsWith(".pptx")) {
    return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  }
  if (lower.endsWith(".odt")) return "application/vnd.oasis.opendocument.text";
  if (lower.endsWith(".ods")) return "application/vnd.oasis.opendocument.spreadsheet";
  if (lower.endsWith(".odp")) return "application/vnd.oasis.opendocument.presentation";
  if (lower.endsWith(".rtf")) return "application/rtf";
  if (lower.endsWith(".txt")) return "text/plain; charset=utf-8";
  if (lower.endsWith(".json")) return "application/json; charset=utf-8";
  if (lower.endsWith(".xml")) return "application/xml; charset=utf-8";
  if (lower.endsWith(".zip")) return "application/zip";
  if (lower.endsWith(".rar")) return "application/vnd.rar";
  if (lower.endsWith(".7z")) return "application/x-7z-compressed";
  if (lower.endsWith(".tar")) return "application/x-tar";
  if (lower.endsWith(".gz")) return "application/gzip";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".mkv")) return "video/x-matroska";
  if (lower.endsWith(".avi")) return "video/x-msvideo";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  return "application/octet-stream";
}
