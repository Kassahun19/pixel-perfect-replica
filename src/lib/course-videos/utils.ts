export const COURSE_VIDEOS_BUCKET = "ezana-course-videos";
export const EZANA_VIDEO_SCHEME = "ezana-video://";
export const DEFAULT_MAX_COURSE_VIDEO_MB = 512;

export const VALID_COURSE_VIDEO_PATH =
  /^[a-zA-Z0-9_-]{8,64}\/[a-zA-Z0-9._-]{1,220}$/;

export const SUPPORTED_VIDEO_EXTENSIONS = ["mp4", "webm", "mov", "avi", "mkv"] as const;
export type SupportedVideoExtension = (typeof SUPPORTED_VIDEO_EXTENSIONS)[number];

export const SUPPORTED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-msvideo",
  "video/avi",
  "video/x-matroska",
  "video/matroska",
] as const;

export const VIDEO_FILE_INPUT_ACCEPT = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-msvideo",
  "video/x-matroska",
  ".mp4",
  ".webm",
  ".mov",
  ".avi",
  ".mkv",
].join(",");

const EXT_TO_MIME: Record<SupportedVideoExtension, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
  mkv: "video/x-matroska",
};

const MIME_TO_EXT: Record<string, SupportedVideoExtension> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-msvideo": "avi",
  "video/avi": "avi",
  "video/x-matroska": "mkv",
  "video/matroska": "mkv",
};

export function getMaxCourseVideoMb(): number {
  const rawVite =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env["VITE_MAX_COURSE_VIDEO_MB"] as string | undefined)
      : undefined;
  const rawProc =
    typeof process !== "undefined" && process.env
      ? (process.env["MAX_COURSE_VIDEO_MB"] ?? process.env["VITE_MAX_COURSE_VIDEO_MB"])
      : undefined;
  const parsed = Number(rawProc ?? rawVite ?? DEFAULT_MAX_COURSE_VIDEO_MB);
  if (!Number.isFinite(parsed) || parsed < 50) return DEFAULT_MAX_COURSE_VIDEO_MB;
  return Math.floor(parsed);
}

export function getMaxCourseVideoBytes(): number {
  return getMaxCourseVideoMb() * 1024 * 1024;
}

export function getVideoExtension(filename: string): string {
  const leaf = (filename || "").split(/[/\\]/).pop() ?? "";
  const dot = leaf.lastIndexOf(".");
  if (dot <= 0) return "";
  return leaf.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function isSupportedVideoExtension(ext: string): ext is SupportedVideoExtension {
  return (SUPPORTED_VIDEO_EXTENSIONS as readonly string[]).includes(ext.toLowerCase());
}

export function contentTypeForVideoFilename(filenameOrPath: string): string {
  const ext = getVideoExtension(filenameOrPath);
  if (isSupportedVideoExtension(ext)) {
    return EXT_TO_MIME[ext];
  }
  return "video/mp4";
}

export type VideoValidationResult =
  | {
      valid: true;
      mimeType: string;
      extension: SupportedVideoExtension;
      formatLabel: string;
      compatibilityNotice?: string;
    }
  | {
      valid: false;
      error: string;
    };

export function validateVideoFile(
  file: { name: string; type?: string | null; size: number },
  maxBytes: number = getMaxCourseVideoBytes(),
): VideoValidationResult {
  if (!file || !file.name) {
    return { valid: false, error: "Select a valid video file." };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { valid: false, error: "Selected video file is empty." };
  }
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      error: `Video exceeds the ${maxMb} MB maximum file size limit.`,
    };
  }

  const rawType = (file.type ?? "").split(";")[0]!.trim().toLowerCase();
  const ext = getVideoExtension(file.name);
  const extSupported = isSupportedVideoExtension(ext);
  const mimeExt = MIME_TO_EXT[rawType];

  if (!extSupported && !mimeExt) {
    return {
      valid: false,
      error: "Unsupported video format. Upload MP4, WebM, MOV, AVI, or MKV.",
    };
  }

  if (
    rawType &&
    rawType !== "application/octet-stream" &&
    !rawType.startsWith("video/") &&
    !mimeExt
  ) {
    return {
      valid: false,
      error: `Unsupported file type (${rawType}). Please upload a valid video file.`,
    };
  }

  const finalExt: SupportedVideoExtension = extSupported ? ext : (mimeExt ?? "mp4");
  const mimeType = EXT_TO_MIME[finalExt];
  const formatLabel = finalExt.toUpperCase();

  let compatibilityNotice: string | undefined;
  if (finalExt === "avi" || finalExt === "mkv") {
    compatibilityNotice =
      "MP4 (H.264 video + AAC audio) is recommended for widest browser playback; AVI/MKV playback depends on learner browser support.";
  }

  return {
    valid: true,
    mimeType,
    extension: finalExt,
    formatLabel,
    ...(compatibilityNotice ? { compatibilityNotice } : {}),
  };
}

export function sanitizeVideoFilename(originalName: string): string {
  const leaf = (originalName || "lesson-video.mp4").split(/[/\\]/).pop() ?? "lesson-video.mp4";
  const lastDot = leaf.lastIndexOf(".");
  const rawStem = lastDot > 0 ? leaf.slice(0, lastDot) : leaf;
  const rawExt = lastDot > 0 ? leaf.slice(lastDot + 1) : "mp4";

  const cleanExt = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "");
  const finalExt: SupportedVideoExtension = isSupportedVideoExtension(cleanExt) ? cleanExt : "mp4";

  const cleanStem = rawStem
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^[_-]+|[_-]+$/g, "")
    .replace(/-+/g, "-")
    .slice(0, 72);

  return `${cleanStem || "video"}.${finalExt}`;
}

export function buildCourseVideoStoragePath(
  courseId: string,
  lessonNumberOrTag: number | string,
  originalFilename: string,
  uniqueToken: string = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID().slice(0, 8)
    : `${Date.now().toString(36)}`,
): string {
  const safeCourseId = courseId.trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(safeCourseId)) {
    throw new Error("Invalid course identifier for video storage path.");
  }

  const prefix =
    typeof lessonNumberOrTag === "number" && Number.isFinite(lessonNumberOrTag)
      ? `lesson-${String(Math.max(1, Math.floor(lessonNumberOrTag))).padStart(3, "0")}`
      : `lesson-${String(lessonNumberOrTag || "item")
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 24) || "item"}`;

  const safeToken =
    uniqueToken.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "v1";
  const safeName = sanitizeVideoFilename(originalFilename);
  const path = `${safeCourseId}/${prefix}-${safeToken}-${safeName}`;
  if (!VALID_COURSE_VIDEO_PATH.test(path)) {
    throw new Error("Could not construct a valid storage path for this video.");
  }
  return path;
}

export function toStoredCourseVideoRef(storagePath: string): string {
  const cleaned = storagePath.trim().replace(/^\/+/, "");
  return `${EZANA_VIDEO_SCHEME}${cleaned}`;
}

export function isStoredCourseVideoRef(url: string | null | undefined): boolean {
  return Boolean(url && url.trim().startsWith(EZANA_VIDEO_SCHEME));
}

export function parseStoredCourseVideoPath(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed.startsWith(EZANA_VIDEO_SCHEME)) return null;
  const rel = trimmed.slice(EZANA_VIDEO_SCHEME.length).replace(/^\/+/, "");
  if (!rel || rel.includes("..") || !VALID_COURSE_VIDEO_PATH.test(rel)) return null;
  return rel;
}

export function formatVideoBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatDurationClock(totalSeconds: number | null | undefined): string {
  if (!totalSeconds || !Number.isFinite(totalSeconds) || totalSeconds <= 0) return "0:00";
  const s = Math.round(totalSeconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function lessonTitleFromFilename(filename: string): string {
  const leaf = (filename || "New Lesson").split(/[/\\]/).pop() ?? "New Lesson";
  const stem = leaf.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim();
  return stem || "New Video Lesson";
}

export async function extractVideoDurationSeconds(file: File): Promise<number | null> {
  if (typeof document === "undefined" || typeof URL === "undefined") return null;
  if (typeof URL.createObjectURL !== "function") return null;

  return new Promise<number | null>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    let settled = false;

    const finish = (secs: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(secs);
    };

    const timer = window.setTimeout(() => finish(null), 4500);
    video.onloadedmetadata = () => {
      const dur = video.duration;
      finish(Number.isFinite(dur) && dur > 0 ? Math.round(dur) : null);
    };
    video.onerror = () => finish(null);
    video.src = objectUrl;
  });
}
