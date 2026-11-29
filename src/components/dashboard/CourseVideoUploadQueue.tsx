import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Film,
  Loader2,
  RotateCcw,
  Upload,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  VIDEO_FILE_INPUT_ACCEPT,
  extractVideoDurationSeconds,
  formatDurationClock,
  formatVideoBytes,
  getMaxCourseVideoMb,
  lessonTitleFromFilename,
  validateVideoFile,
} from "@/lib/course-videos/utils";
import { attachUploadedVideoToCourse } from "@/lib/course-videos/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type QueuedVideoStatus = "queued" | "uploading" | "uploaded" | "error" | "cancelled";

export interface QueuedLessonVideo {
  id: string;
  file: File;
  previewUrl: string | null;
  lessonTitle: string;
  lessonDescription: string;
  moduleTitle: string;
  formatLabel: string;
  mimeType: string;
  fileSize: number;
  durationSeconds: number | null;
  published: boolean;
  isFreePreview: boolean | null;
  compatibilityNotice?: string | undefined;
  status: QueuedVideoStatus;
  progress: number;
  error?: string | undefined;
}

export async function processQueuedVideoUploads(params: {
  queue: QueuedLessonVideo[];
  setQueue: React.Dispatch<React.SetStateAction<QueuedLessonVideo[]>>;
  courseId: string;
  courseStatus?: "draft" | "published" | "archived" | undefined;
  courseInstructorId?: string | null | undefined;
  startPosition: number;
  abortControllers: Map<string, AbortController>;
  onlyItemId?: string | undefined;
}): Promise<{ succeeded: number; failed: number }> {
  const {
    queue,
    setQueue,
    courseId,
    courseStatus,
    courseInstructorId,
    startPosition,
    abortControllers,
    onlyItemId,
  } = params;

  const targets = queue.filter((item) => {
    if (onlyItemId) return item.id === onlyItemId;
    return item.status === "queued" || item.status === "error" || item.status === "cancelled";
  });

  let succeeded = 0;
  let failed = 0;
  let offset = 0;

  for (const item of targets) {
    const position = startPosition + offset;
    offset += 1;
    const controller = new AbortController();
    abortControllers.set(item.id, controller);

    setQueue((prev) =>
      prev.map((q) =>
        q.id === item.id ? { ...q, status: "uploading", progress: 0, error: undefined } : q,
      ),
    );

    try {
      await attachUploadedVideoToCourse({
        courseId,
        courseStatus,
        courseInstructorId,
        file: item.file,
        lessonTitle: item.lessonTitle.trim() || lessonTitleFromFilename(item.file.name),
        lessonDescription: item.lessonDescription,
        moduleTitle: item.moduleTitle,
        position,
        durationSeconds: item.durationSeconds,
        published: item.published,
        isFreePreview: item.isFreePreview,
        signal: controller.signal,
        onProgress: (p) => {
          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, progress: p.percent } : q)),
          );
        },
      });

      succeeded += 1;
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: "uploaded", progress: 100, error: undefined } : q,
        ),
      );
    } catch (err) {
      failed += 1;
      const aborted = err instanceof DOMException && err.name === "AbortError";
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                status: aborted ? "cancelled" : "error",
                error: aborted
                  ? "Upload cancelled"
                  : err instanceof Error
                    ? err.message
                    : "Upload failed",
              }
            : q,
        ),
      );
    } finally {
      abortControllers.delete(item.id);
    }
  }

  return { succeeded, failed };
}

export function CourseVideoUploadQueue({
  queue,
  onChange,
  courseId,
  courseStatus,
  courseInstructorId,
  nextPositionStart,
  disabled = false,
  onUploadedLesson,
}: {
  queue: QueuedLessonVideo[];
  onChange: React.Dispatch<React.SetStateAction<QueuedLessonVideo[]>>;
  courseId?: string | null;
  courseStatus?: "draft" | "published" | "archived";
  courseInstructorId?: string | null;
  nextPositionStart: number;
  disabled?: boolean;
  onUploadedLesson?: () => Promise<void> | void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const controllersRef = useRef<Map<string, AbortController>>(new Map());
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const [dragging, setDragging] = useState(false);
  const [batchUploading, setBatchUploading] = useState(false);

  useEffect(() => {
    const urls = previewUrlsRef.current;
    const controllers = controllersRef.current;
    return () => {
      for (const ctrl of controllers.values()) ctrl.abort();
      controllers.clear();
      for (const url of urls) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore revoke errors
        }
      }
      urls.clear();
    };
  }, []);

  async function addFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (!files.length) return;

    const accepted: QueuedLessonVideo[] = [];
    for (const file of files) {
      const check = validateVideoFile(file);
      if (!check.valid) {
        toast.error(`${file.name}: ${check.error}`);
        continue;
      }

      const id = crypto.randomUUID();
      const previewUrl =
        typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
          ? URL.createObjectURL(file)
          : null;
      if (previewUrl) previewUrlsRef.current.add(previewUrl);

      const durationSeconds = await extractVideoDurationSeconds(file).catch(() => null);

      accepted.push({
        id,
        file,
        previewUrl,
        lessonTitle: lessonTitleFromFilename(file.name),
        lessonDescription: "",
        moduleTitle: "",
        formatLabel: check.formatLabel,
        mimeType: check.mimeType,
        fileSize: file.size,
        durationSeconds,
        published: true,
        isFreePreview: null,
        compatibilityNotice: check.compatibilityNotice,
        status: "queued",
        progress: 0,
      });
    }

    if (accepted.length > 0) {
      onChange((prev) => [...prev, ...accepted]);
    }
  }

  function removeItem(item: QueuedLessonVideo) {
    const ctrl = controllersRef.current.get(item.id);
    if (ctrl) ctrl.abort();
    if (item.previewUrl) {
      try {
        URL.revokeObjectURL(item.previewUrl);
      } catch {
        // Ignore revoke errors
      }
      previewUrlsRef.current.delete(item.previewUrl);
    }
    onChange((prev) => prev.filter((q) => q.id !== item.id));
  }

  function cancelItem(itemId: string) {
    controllersRef.current.get(itemId)?.abort();
  }

  async function uploadNow(onlyItemId?: string) {
    if (!courseId) return;
    setBatchUploading(true);
    try {
      const res = await processQueuedVideoUploads({
        queue,
        setQueue: onChange,
        courseId,
        courseStatus,
        courseInstructorId,
        startPosition: nextPositionStart,
        abortControllers: controllersRef.current,
        onlyItemId,
      });
      if (res.succeeded > 0) {
        toast.success(
          res.succeeded === 1
            ? "Video lesson uploaded and attached to course."
            : `${res.succeeded} video lessons uploaded and attached.`,
        );
        await onUploadedLesson?.();
      }
      if (res.failed > 0) {
        toast.error(`${res.failed} video upload(s) did not complete. You can retry failed items.`);
      }
    } finally {
      setBatchUploading(false);
    }
  }

  const pendingCount = queue.filter(
    (q) => q.status === "queued" || q.status === "error" || q.status === "cancelled",
  ).length;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-secondary/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Upload Video Lessons from Computer</p>
          <p className="text-xs text-muted-foreground">
            Drag &amp; drop one or multiple videos (MP4 H.264/AAC preferred, WebM, MOV, AVI, MKV · up
            to {getMaxCourseVideoMb()} MB each).
          </p>
        </div>
        {courseId && pendingCount > 0 && (
          <Button
            type="button"
            size="sm"
            variant="emerald"
            disabled={disabled || batchUploading}
            onClick={() => void uploadNow()}
          >
            {batchUploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            Upload Queued ({pendingCount})
          </Button>
        )}
      </div>

      {/* Drag and drop zone */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !disabled) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled && e.dataTransfer.files?.length) {
            void addFiles(e.dataTransfer.files);
          }
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors",
          dragging
            ? "border-primary bg-primary/5"
            : "border-border bg-card/70 hover:border-primary/60 hover:bg-card",
          disabled && "pointer-events-none opacity-50",
        )}
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Video className="h-5 w-5" />
        </div>
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-foreground">
            Drop video files here, or <span className="text-primary underline">browse computer</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {courseId
              ? "Queue multiple lessons to upload now or when you save the course."
              : "Queued videos will upload automatically right after the course is created."}
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={VIDEO_FILE_INPUT_ACCEPT}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void addFiles(e.target.files);
            }
            e.target.value = "";
          }}
        />
      </div>

      {/* Queued / Uploading / Completed Items */}
      {queue.length > 0 && (
        <div className="space-y-2.5">
          {queue.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-border bg-card p-3 shadow-xs space-y-2.5"
            >
              <div className="flex flex-wrap items-start gap-3">
                {item.previewUrl ? (
                  <video
                    src={item.previewUrl}
                    preload="metadata"
                    muted
                    className="h-16 w-28 shrink-0 rounded-lg border border-border bg-deep object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-28 shrink-0 items-center justify-center rounded-lg border border-border bg-deep text-gold">
                    <Film className="h-5 w-5" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="truncate text-xs font-semibold text-foreground">
                      {item.status === "uploading"
                        ? `Uploading: ${item.file.name}`
                        : item.file.name}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="muted" className="text-[10px]">
                        {item.formatLabel}
                      </Badge>
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        {formatVideoBytes(item.fileSize)}
                      </span>
                      {item.durationSeconds ? (
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          · {formatDurationClock(item.durationSeconds)}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {item.compatibilityNotice && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400">
                      {item.compatibilityNotice}
                    </p>
                  )}

                  {/* Progress & Status Bar */}
                  {item.status === "uploading" && (
                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center justify-between text-[11px] font-medium">
                        <span className="text-primary">Status: Uploading…</span>
                        <span className="tabular-nums text-foreground">
                          Progress: {item.progress}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-200"
                          style={{ width: `${Math.max(4, item.progress)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {item.status === "uploaded" && (
                    <p className="inline-flex items-center gap-1 text-xs font-medium text-success">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Status: Successfully Uploaded!
                    </p>
                  )}

                  {(item.status === "error" || item.status === "cancelled") && (
                    <p className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {item.error || "Upload interrupted"}
                    </p>
                  )}
                </div>

                {/* Row actions */}
                <div className="flex items-center gap-1">
                  {item.status === "uploading" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => cancelItem(item.id)}
                    >
                      Cancel
                    </Button>
                  ) : (
                    <>
                      {(item.status === "error" || item.status === "cancelled") && courseId && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={disabled || batchUploading}
                          onClick={() => void uploadNow(item.id)}
                        >
                          <RotateCcw className="h-3 w-3" /> Retry
                        </Button>
                      )}
                      {item.status === "queued" && courseId && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={disabled || batchUploading}
                          onClick={() => void uploadNow(item.id)}
                        >
                          <Upload className="h-3 w-3" /> Upload
                        </Button>
                      )}
                      {item.status !== "uploaded" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove ${item.file.name}`}
                          onClick={() => removeItem(item)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Editable lesson metadata fields */}
              {item.status !== "uploaded" && (
                <div className="grid gap-2 border-t border-border/70 pt-2 sm:grid-cols-2">
                  <Input
                    value={item.lessonTitle}
                    disabled={item.status === "uploading"}
                    onChange={(e) =>
                      onChange((prev) =>
                        prev.map((q) =>
                          q.id === item.id ? { ...q, lessonTitle: e.target.value } : q,
                        ),
                      )
                    }
                    placeholder="Lesson title"
                    className="h-8 text-xs"
                  />
                  <Input
                    value={item.moduleTitle}
                    disabled={item.status === "uploading"}
                    onChange={(e) =>
                      onChange((prev) =>
                        prev.map((q) =>
                          q.id === item.id ? { ...q, moduleTitle: e.target.value } : q,
                        ),
                      )
                    }
                    placeholder="Module / Section (optional)"
                    className="h-8 text-xs"
                  />
                  <Input
                    value={item.lessonDescription}
                    disabled={item.status === "uploading"}
                    onChange={(e) =>
                      onChange((prev) =>
                        prev.map((q) =>
                          q.id === item.id ? { ...q, lessonDescription: e.target.value } : q,
                        ),
                      )
                    }
                    placeholder="Short lesson description (optional)"
                    className="h-8 text-xs sm:col-span-2"
                  />
                  <div className="flex flex-wrap items-center gap-4 text-xs sm:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={item.published}
                        disabled={item.status === "uploading"}
                        onChange={(e) =>
                          onChange((prev) =>
                            prev.map((q) =>
                              q.id === item.id ? { ...q, published: e.target.checked } : q,
                            ),
                          )
                        }
                      />
                      <span>Published</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={item.isFreePreview === true}
                        disabled={item.status === "uploading"}
                        onChange={(e) =>
                          onChange((prev) =>
                            prev.map((q) =>
                              q.id === item.id
                                ? { ...q, isFreePreview: e.target.checked ? true : null }
                                : q,
                            ),
                          )
                        }
                      />
                      <span>Mark as free preview lesson</span>
                    </label>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
