import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Film,
  GripVertical,
  Loader2,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { isFreeLesson } from "@/lib/access";
import {
  VIDEO_FILE_INPUT_ACCEPT,
  extractVideoDurationSeconds,
  formatDurationClock,
  formatVideoBytes,
  parseStoredCourseVideoPath,
  validateVideoFile,
} from "@/lib/course-videos/utils";
import {
  deleteCourseLessonAndVideo,
  fetchAuthorizedLessonPlaybackUrl,
  fetchCourseVideoMetadata,
  reorderCourseLessons,
  replaceLessonVideoFile,
  syncCourseDurationHours,
  updateLessonVideoMetadata,
  type CourseVideoMetadataItem,
} from "@/lib/course-videos/api";
import type { CourseRow, LessonRow } from "@/lib/owner/types";
import { VideoPlayer } from "@/components/dashboard/VideoPlayer";
import { ConfirmButton } from "@/components/dashboard/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  CourseVideoUploadQueue,
  type QueuedLessonVideo,
} from "./CourseVideoUploadQueue";

function safeExternalVideoHref(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
}

export function CourseLessonsManagerDialog({
  course,
  lessons,
  open,
  onOpenChange,
  onRefresh,
}: {
  course: CourseRow | null;
  lessons: LessonRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRefresh: (msg?: string) => Promise<void>;
}) {
  const [metaByLesson, setMetaByLesson] = useState<Map<string, CourseVideoMetadataItem>>(new Map());
  const [mediaByLesson, setMediaByLesson] = useState<Map<string, string>>(new Map());
  const [uploadQueue, setUploadQueue] = useState<QueuedLessonVideo[]>([]);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [showUrlForm, setShowUrlForm] = useState(false);
  const [newLessonForm, setNewLessonForm] = useState({
    title: "",
    moduleTitle: "",
    description: "",
    duration_minutes: "15",
    video_url: "",
    published: true,
    isFreePreview: false,
  });

  const [editingLesson, setEditingLesson] = useState<LessonRow | null>(null);
  const [editForm, setEditForm] = useState({
    title: "",
    moduleTitle: "",
    description: "",
    duration_minutes: "10",
    published: true,
    accessMode: "default" as "default" | "free" | "paid",
  });
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replaceProgress, setReplaceProgress] = useState<number>(0);
  const [replacingVideo, setReplacingVideo] = useState(false);
  const replaceCtrlRef = useRef<AbortController | null>(null);

  const [previewLesson, setPreviewLesson] = useState<LessonRow | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const sortedLessons = useMemo(
    () => [...lessons].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)),
    [lessons],
  );

  async function loadCourseDetails(courseId: string, currentLessons: LessonRow[]) {
    const items = await fetchCourseVideoMetadata(courseId);
    const nextMeta = new Map<string, CourseVideoMetadataItem>();
    for (const item of items) nextMeta.set(item.lessonId, item);
    setMetaByLesson(nextMeta);

    if (currentLessons.length > 0) {
      const { data: mediaRows } = await supabase
        .from("lesson_media")
        .select("lesson_id,video_url")
        .in(
          "lesson_id",
          currentLessons.map((l) => l.id),
        );
      const nextMedia = new Map<string, string>();
      for (const m of mediaRows ?? []) {
        if (m.video_url) nextMedia.set(m.lesson_id, m.video_url);
      }
      setMediaByLesson(nextMedia);
    } else {
      setMediaByLesson(new Map());
    }
  }

  useEffect(() => {
    if (!open || !course) return;
    setUploadQueue([]);
    void loadCourseDetails(course.id, sortedLessons);
  }, [open, course, sortedLessons]);

  const nextPos = useMemo(
    () => sortedLessons.reduce((max, l) => Math.max(max, l.position), 0) + 1,
    [sortedLessons],
  );

  function openEditDialog(lesson: LessonRow) {
    const meta = metaByLesson.get(lesson.id);
    setEditingLesson(lesson);
    setReplaceFile(null);
    setReplaceProgress(0);
    setReplacingVideo(false);
    setEditForm({
      title: lesson.title,
      moduleTitle: meta?.moduleTitle ?? "",
      description: lesson.description ?? "",
      duration_minutes: String(lesson.duration_minutes || 10),
      published: meta?.published ?? true,
      accessMode:
        meta?.isFreePreview === true ? "free" : meta?.isFreePreview === false ? "paid" : "default",
    });
  }

  async function saveLessonEdits(e: React.FormEvent) {
    e.preventDefault();
    if (!course || !editingLesson || !editForm.title.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from("lessons")
        .update({
          title: editForm.title.trim(),
          description: editForm.description.trim() || null,
          duration_minutes: Math.max(1, Number(editForm.duration_minutes) || 1),
        })
        .eq("id", editingLesson.id);
      if (error) throw new Error(error.message);

      const isFreePreview =
        editForm.accessMode === "free" ? true : editForm.accessMode === "paid" ? false : null;

      await updateLessonVideoMetadata({
        action: "update",
        courseId: course.id,
        lessonId: editingLesson.id,
        lessonTitle: editForm.title.trim(),
        moduleTitle: editForm.moduleTitle.trim(),
        published: editForm.published,
        isFreePreview,
        position: editingLesson.position,
      });

      if (replaceFile) {
        setReplacingVideo(true);
        const ctrl = new AbortController();
        replaceCtrlRef.current = ctrl;
        const durationSecs = await extractVideoDurationSeconds(replaceFile).catch(() => null);
        const oldStoragePath =
          metaByLesson.get(editingLesson.id)?.storagePath ??
          parseStoredCourseVideoPath(mediaByLesson.get(editingLesson.id));
        await replaceLessonVideoFile({
          courseId: course.id,
          lessonId: editingLesson.id,
          lessonTitle: editForm.title.trim(),
          position: editingLesson.position,
          file: replaceFile,
          durationSeconds: durationSecs,
          oldStoragePath,
          signal: ctrl.signal,
          onProgress: (p) => setReplaceProgress(p.percent),
        });
      }

      await syncCourseDurationHours(course.id);
      setEditingLesson(null);
      await onRefresh("Lesson updated");
      await loadCourseDetails(course.id, sortedLessons);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update lesson.");
    } finally {
      setReplacingVideo(false);
      replaceCtrlRef.current = null;
      setBusy(false);
    }
  }

  async function togglePublished(lesson: LessonRow) {
    if (!course) return;
    const current = metaByLesson.get(lesson.id)?.published ?? true;
    try {
      await updateLessonVideoMetadata({
        action: "update",
        courseId: course.id,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        position: lesson.position,
        published: !current,
      });
      await loadCourseDetails(course.id, sortedLessons);
      toast.success(!current ? "Lesson published" : "Lesson unpublished");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update visibility.");
    }
  }

  async function moveLesson(lessonId: string, direction: -1 | 1) {
    if (!course) return;
    const idx = sortedLessons.findIndex((l) => l.id === lessonId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sortedLessons.length) return;
    const reordered = [...sortedLessons];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved!);
    await applyReorder(reordered.map((l) => l.id));
  }

  async function applyReorder(orderedLessonIds: string[]) {
    if (!course) return;
    setBusy(true);
    try {
      await reorderCourseLessons({ courseId: course.id, orderedLessonIds });
      await onRefresh("Lesson order updated");
      await loadCourseDetails(course.id, sortedLessons);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reorder lessons.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDropReorder(targetLessonId: string) {
    if (!draggedId || draggedId === targetLessonId) {
      setDraggedId(null);
      return;
    }
    const fromIdx = sortedLessons.findIndex((l) => l.id === draggedId);
    const toIdx = sortedLessons.findIndex((l) => l.id === targetLessonId);
    setDraggedId(null);
    if (fromIdx < 0 || toIdx < 0) return;

    const next = [...sortedLessons];
    const [item] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, item!);
    await applyReorder(next.map((l) => l.id));
  }

  async function handleDeleteLesson(lesson: LessonRow) {
    if (!course) return;
    setBusy(true);
    try {
      await deleteCourseLessonAndVideo({ courseId: course.id, lessonId: lesson.id });
      await onRefresh("Lesson and video removed");
      await loadCourseDetails(course.id, sortedLessons.filter((l) => l.id !== lesson.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete lesson.");
    } finally {
      setBusy(false);
    }
  }

  async function addExternalLesson(e: React.FormEvent) {
    e.preventDefault();
    if (!course || !newLessonForm.title.trim()) return;
    setBusy(true);
    try {
      const { data: created, error } = await supabase
        .from("lessons")
        .insert({
          course_id: course.id,
          title: newLessonForm.title.trim(),
          description: newLessonForm.description.trim() || null,
          position: nextPos,
          duration_minutes: Math.max(1, Number(newLessonForm.duration_minutes) || 15),
        })
        .select("id")
        .single();
      if (error || !created) throw new Error(error?.message || "Could not create lesson.");

      const safeUrl = safeExternalVideoHref(newLessonForm.video_url);
      if (safeUrl) {
        await supabase.from("lesson_media").insert({
          lesson_id: created.id,
          video_url: safeUrl,
        });
      }

      await updateLessonVideoMetadata({
        action: "update",
        courseId: course.id,
        lessonId: created.id,
        lessonTitle: newLessonForm.title.trim(),
        moduleTitle: newLessonForm.moduleTitle.trim(),
        published: newLessonForm.published,
        isFreePreview: newLessonForm.isFreePreview ? true : null,
        position: nextPos,
      });

      setNewLessonForm({
        title: "",
        moduleTitle: "",
        description: "",
        duration_minutes: "15",
        video_url: "",
        published: true,
        isFreePreview: false,
      });
      await syncCourseDurationHours(course.id);
      setShowUrlForm(false);
      await onRefresh("Lesson added to course");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add lesson.");
    } finally {
      setBusy(false);
    }
  }

  async function openPreview(lesson: LessonRow) {
    if (!course) return;
    setPreviewLesson(lesson);
    setPreviewUrl(null);
    setPreviewError(null);
    setPreviewLoading(true);
    try {
      const res = await fetchAuthorizedLessonPlaybackUrl({
        lessonId: lesson.id,
        courseId: course.id,
      });
      setPreviewUrl(res.url);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : "Could not load video preview.");
    } finally {
      setPreviewLoading(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Course Lessons &amp; Videos — {course?.title}</DialogTitle>
            <DialogDescription>
              Upload local videos, organize lessons into modules, reorder via drag-and-drop, manage
              free previews, and control publication visibility.
            </DialogDescription>
          </DialogHeader>

          {course && (
            <div className="space-y-4">
              <CourseVideoUploadQueue
                queue={uploadQueue}
                onChange={setUploadQueue}
                courseId={course.id}
                courseStatus={course.status}
                courseInstructorId={course.instructor_id}
                nextPositionStart={nextPos}
                disabled={busy}
                onUploadedLesson={async () => {
                  await onRefresh();
                  await loadCourseDetails(course.id, sortedLessons);
                }}
              />

              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Course Curriculum ({sortedLessons.length} lessons · drag rows to reorder)
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowUrlForm((v) => !v)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {showUrlForm ? "Hide Link Form" : "Add Topic / External URL"}
                </Button>
              </div>

              {showUrlForm && (
                <form
                  className="space-y-2.5 rounded-xl border border-border bg-card p-3"
                  onSubmit={(e) => void addExternalLesson(e)}
                >
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input
                      required
                      placeholder="Lesson title"
                      value={newLessonForm.title}
                      onChange={(e) => setNewLessonForm((f) => ({ ...f, title: e.target.value }))}
                    />
                    <Input
                      placeholder="Module / Section (optional)"
                      value={newLessonForm.moduleTitle}
                      onChange={(e) =>
                        setNewLessonForm((f) => ({ ...f, moduleTitle: e.target.value }))
                      }
                    />
                    <Input
                      type="number"
                      min={1}
                      placeholder="Minutes"
                      value={newLessonForm.duration_minutes}
                      onChange={(e) =>
                        setNewLessonForm((f) => ({ ...f, duration_minutes: e.target.value }))
                      }
                    />
                  </div>
                  <Input
                    placeholder="Optional video URL (https://... or /videos/...)"
                    value={newLessonForm.video_url}
                    onChange={(e) => setNewLessonForm((f) => ({ ...f, video_url: e.target.value }))}
                  />
                  <Textarea
                    rows={2}
                    placeholder="Lesson description / topic notes (optional)"
                    value={newLessonForm.description}
                    onChange={(e) =>
                      setNewLessonForm((f) => ({ ...f, description: e.target.value }))
                    }
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-4 text-xs">
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={newLessonForm.published}
                          onChange={(e) =>
                            setNewLessonForm((f) => ({ ...f, published: e.target.checked }))
                          }
                        />
                        <span>Published</span>
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={newLessonForm.isFreePreview}
                          onChange={(e) =>
                            setNewLessonForm((f) => ({ ...f, isFreePreview: e.target.checked }))
                          }
                        />
                        <span>Free Preview</span>
                      </label>
                    </div>
                    <Button type="submit" size="sm" variant="emerald" disabled={busy}>
                      <Plus className="h-3.5 w-3.5" /> Add Lesson
                    </Button>
                  </div>
                </form>
              )}

              <div className="space-y-2">
                {sortedLessons.map((lesson, idx) => {
                  const meta = metaByLesson.get(lesson.id);
                  const mediaUrl = mediaByLesson.get(lesson.id) ?? "";
                  const isPublished = meta?.published ?? true;
                  const isFree =
                    meta?.isFreePreview === true ||
                    (meta?.isFreePreview !== false && isFreeLesson(idx));
                  const hasVideo = Boolean(mediaUrl || meta?.storagePath);
                  const prevModule = idx > 0 ? metaByLesson.get(sortedLessons[idx - 1]!.id)?.moduleTitle : "";
                  const showModuleHeader = Boolean(meta?.moduleTitle && meta.moduleTitle !== prevModule);

                  return (
                    <div key={lesson.id} className="space-y-1.5">
                      {showModuleHeader && (
                        <div className="px-1 pt-2 text-xs font-bold uppercase tracking-wider text-primary">
                          Module: {meta?.moduleTitle}
                        </div>
                      )}
                      <div
                        draggable={!busy}
                        onDragStart={() => setDraggedId(lesson.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => void handleDropReorder(lesson.id)}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2.5 transition-colors hover:border-primary/40"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <GripVertical
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground"
                          />
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-secondary text-xs font-bold tabular-nums text-primary">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-semibold">{lesson.title}</p>
                              <Badge variant={isPublished ? "success" : "muted"} className="text-[10px]">
                                {isPublished ? "Published" : "Draft"}
                              </Badge>
                              <Badge variant={isFree ? "gold" : "muted"} className="text-[10px]">
                                {isFree ? "Free Preview" : "Pro / Paid"}
                              </Badge>
                            </div>
                            <p className="truncate text-xs text-muted-foreground">
                              {meta?.durationSeconds
                                ? formatDurationClock(meta.durationSeconds)
                                : `${lesson.duration_minutes} min`}
                              {meta?.originalFilename ? ` · ${meta.originalFilename}` : ""}
                              {meta?.fileSize ? ` (${formatVideoBytes(meta.fileSize)})` : ""}
                              {!hasVideo ? " · No video uploaded" : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Move ${lesson.title} up`}
                            disabled={busy || idx === 0}
                            onClick={() => void moveLesson(lesson.id, -1)}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Move ${lesson.title} down`}
                            disabled={busy || idx === sortedLessons.length - 1}
                            onClick={() => void moveLesson(lesson.id, 1)}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!hasVideo}
                            onClick={() => void openPreview(lesson)}
                          >
                            <Play className="h-3.5 w-3.5" /> Preview
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={isPublished ? "Unpublish lesson" : "Publish lesson"}
                            onClick={() => void togglePublished(lesson)}
                          >
                            {isPublished ? (
                              <Eye className="h-3.5 w-3.5" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openEditDialog(lesson)}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <ConfirmButton
                            title="Delete Lesson & Video?"
                            description={`Permanently remove "${lesson.title}" and its stored video file from this course?`}
                            onConfirm={() => void handleDeleteLesson(lesson)}
                            trigger={
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label="Delete lesson"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-destructive" />
                              </Button>
                            }
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
                {sortedLessons.length === 0 && (
                  <p className="rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                    No lessons yet. Upload videos above to build your curriculum.
                  </p>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Lesson & Replace Video Dialog */}
      <Dialog open={!!editingLesson} onOpenChange={(o) => !o && !replacingVideo && setEditingLesson(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Lesson — {editingLesson?.title}</DialogTitle>
            <DialogDescription>
              Update lesson details, module grouping, access level, or replace the stored video file.
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={(e) => void saveLessonEdits(e)}>
            <label className="block space-y-1 text-sm font-medium">
              Lesson Title
              <Input
                required
                value={editForm.title}
                onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
              />
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block space-y-1 text-sm font-medium">
                Module / Section
                <Input
                  value={editForm.moduleTitle}
                  onChange={(e) => setEditForm((f) => ({ ...f, moduleTitle: e.target.value }))}
                  placeholder="Module 1: Foundations"
                />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                Duration (minutes)
                <Input
                  type="number"
                  min={1}
                  value={editForm.duration_minutes}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, duration_minutes: e.target.value }))
                  }
                />
              </label>
            </div>
            <label className="block space-y-1 text-sm font-medium">
              Lesson Description
              <Textarea
                rows={2}
                value={editForm.description}
                onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
              />
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block space-y-1 text-sm font-medium">
                Access Control
                <select
                  value={editForm.accessMode}
                  onChange={(e) =>
                    setEditForm((f) => ({
                      ...f,
                      accessMode: e.target.value as "default" | "free" | "paid",
                    }))
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="default">Default (First lesson free preview)</option>
                  <option value="free">Free Preview</option>
                  <option value="paid">Paid / Enrolled Only</option>
                </select>
              </label>
              <label className="flex items-end gap-2 pb-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={editForm.published}
                  onChange={(e) => setEditForm((f) => ({ ...f, published: e.target.checked }))}
                />
                <span>Published (visible to students)</span>
              </label>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-secondary/20 p-3">
              <p className="text-xs font-semibold">Replace Video File (optional)</p>
              <Input
                type="file"
                accept={VIDEO_FILE_INPUT_ACCEPT}
                disabled={replacingVideo}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  if (file) {
                    const check = validateVideoFile(file);
                    if (!check.valid) {
                      toast.error(check.error);
                      e.target.value = "";
                      return;
                    }
                  }
                  setReplaceFile(file);
                }}
              />
              {replaceFile && (
                <p className="text-xs text-muted-foreground">
                  Selected replacement: {replaceFile.name} ({formatVideoBytes(replaceFile.size)})
                </p>
              )}
              {replacingVideo && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span>Replacing video…</span>
                    <span className="tabular-nums">{replaceProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${Math.max(5, replaceProgress)}%` }}
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => replaceCtrlRef.current?.abort()}
                  >
                    Cancel Replacement
                  </Button>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={replacingVideo}
                onClick={() => setEditingLesson(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="emerald" disabled={busy || replacingVideo}>
                {replacingVideo ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading…
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" /> Save Changes
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Secure Video Preview Modal */}
      <Dialog open={!!previewLesson} onOpenChange={(o) => !o && setPreviewLesson(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{previewLesson?.title}</DialogTitle>
            <DialogDescription>Online video playback preview</DialogDescription>
          </DialogHeader>
          <div className="overflow-hidden rounded-xl bg-deep">
            {previewLoading ? (
              <div className="flex aspect-video items-center justify-center gap-2 text-sm text-deep-muted">
                <Loader2 className="h-5 w-5 animate-spin" /> Loading video stream…
              </div>
            ) : previewError ? (
              <div className="flex aspect-video flex-col items-center justify-center gap-2 p-6 text-center text-sm text-deep-foreground">
                <Film className="h-8 w-8 text-gold" />
                <p>{previewError}</p>
              </div>
            ) : previewUrl && previewLesson ? (
              <VideoPlayer url={previewUrl} title={previewLesson.title} />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
