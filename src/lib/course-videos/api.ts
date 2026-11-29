import * as tus from "tus-js-client";
import { supabase } from "@/integrations/supabase/client";
import {
  COURSE_VIDEOS_BUCKET,
  toStoredCourseVideoRef,
  validateVideoFile,
} from "./utils";

export interface VideoUploadProgress {
  loaded: number;
  total: number;
  percent: number;
}

export interface UploadedStorageVideo {
  storagePath: string;
  videoRef: string;
  fileSize: number;
  mimeType: string;
}

export interface CourseVideoMetadataItem {
  id: string;
  courseId: string;
  lessonId: string;
  lessonTitle?: string;
  moduleTitle: string;
  originalFilename?: string;
  storagePath?: string;
  fileSize?: number;
  mimeType?: string;
  durationSeconds: number | null;
  position: number;
  uploadedBy?: string;
  uploadedAt?: string;
  published: boolean;
  isFreePreview: boolean | null;
}

export async function getVideoAuthToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  let token = data.session?.access_token;
  if (!token) {
    const userRes = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
    const userId = userRes.data.user?.id;
    if (userId) {
      token = `mock.${btoa(userId)}.token`;
    }
  }
  return token ?? "";
}

function getLiveSupabaseConfig(token: string): { url: string; anonKey: string } | null {
  const url =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env["VITE_SUPABASE_URL"] as string | undefined)
      : undefined;
  const anonKey =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined)
      : undefined;

  if (!url || !anonKey || !token || token.startsWith("mock.")) {
    return null;
  }
  return { url: url.replace(/\/+$/, ""), anonKey };
}

export async function cleanupOrphanedVideoObject(storagePath: string): Promise<void> {
  const token = await getVideoAuthToken();
  if (!token || !storagePath) return;

  await fetch("/api/course-videos/upload", {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ storagePath }),
  }).catch(() => {});

  const live = getLiveSupabaseConfig(token);
  if (live) {
    await supabase.storage.from(COURSE_VIDEOS_BUCKET).remove([storagePath]).catch(() => {});
  }
}

async function uploadViaTusResumable(params: {
  file: File;
  storagePath: string;
  mimeType: string;
  token: string;
  supabaseUrl: string;
  anonKey: string;
  onProgress?: ((p: VideoUploadProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
}): Promise<void> {
  const { file, storagePath, mimeType, token, supabaseUrl, anonKey, onProgress, signal } = params;

  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Upload cancelled", "AbortError"));
      return;
    }

    let settled = false;
    const upload = new tus.Upload(file, {
      endpoint: `${supabaseUrl}/storage/v1/upload/resumable`,
      retryDelays: [0, 1000, 3000, 5000],
      headers: {
        authorization: `Bearer ${token}`,
        apikey: anonKey,
        "x-upsert": "false",
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: 6 * 1024 * 1024,
      metadata: {
        bucketName: COURSE_VIDEOS_BUCKET,
        objectName: storagePath,
        contentType: mimeType,
        cacheControl: "3600",
      },
      onError(error) {
        if (settled) return;
        settled = true;
        cleanupAbort();
        reject(error instanceof Error ? error : new Error(String(error)));
      },
      onProgress(bytesUploaded, bytesTotal) {
        const total = bytesTotal > 0 ? bytesTotal : file.size;
        const percent = total > 0 ? Math.min(100, Math.round((bytesUploaded / total) * 100)) : 0;
        onProgress?.({ loaded: bytesUploaded, total, percent });
      },
      onSuccess() {
        if (settled) return;
        settled = true;
        cleanupAbort();
        onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
        resolve();
      },
    });

    const onAbort = () => {
      if (settled) return;
      settled = true;
      void upload.abort(true).catch(() => {});
      cleanupAbort();
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    const cleanupAbort = () => {
      signal?.removeEventListener("abort", onAbort);
    };

    signal?.addEventListener("abort", onAbort, { once: true });
    upload.start();
  });
}

async function uploadViaServerXhr(params: {
  file: File;
  courseId: string;
  storagePath: string;
  mimeType: string;
  lessonPosition: number;
  token: string;
  onProgress?: ((p: VideoUploadProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
}): Promise<UploadedStorageVideo> {
  const { file, courseId, storagePath, mimeType, lessonPosition, token, onProgress, signal } =
    params;

  return new Promise<UploadedStorageVideo>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Upload cancelled", "AbortError"));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/course-videos/upload", true);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("Content-Type", mimeType);
    xhr.setRequestHeader("x-course-id", courseId);
    xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name));
    xhr.setRequestHeader("x-lesson-position", String(lessonPosition));
    xhr.setRequestHeader("x-storage-path", storagePath);

    const onAbort = () => {
      xhr.abort();
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const percent = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
        onProgress?.({ loaded: ev.loaded, total: ev.total, percent });
      }
    };

    xhr.onload = () => {
      cleanup();
      let payload: {
        ok?: boolean;
        error?: string;
        storagePath?: string;
        videoRef?: string;
        fileSize?: number;
        mimeType?: string;
      } | null = null;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && payload?.ok && payload.storagePath) {
        onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
        resolve({
          storagePath: payload.storagePath,
          videoRef: payload.videoRef ?? toStoredCourseVideoRef(payload.storagePath),
          fileSize: payload.fileSize ?? file.size,
          mimeType: payload.mimeType ?? mimeType,
        });
      } else {
        reject(new Error(payload?.error || `Video upload failed (${xhr.status || "network"}).`));
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error("Network error while uploading video file."));
    };

    xhr.onabort = () => {
      cleanup();
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    xhr.send(file);
  });
}

export async function uploadVideoFileToStorage(params: {
  courseId: string;
  file: File;
  lessonPosition: number;
  onProgress?: ((p: VideoUploadProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
}): Promise<UploadedStorageVideo> {
  const check = validateVideoFile(params.file);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const token = await getVideoAuthToken();
  if (!token) {
    throw new Error("Sign in required before uploading course videos.");
  }

  const prepRes = await fetch("/api/course-videos/upload", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: "prepare",
      courseId: params.courseId,
      filename: params.file.name,
      mimeType: check.mimeType,
      fileSize: params.file.size,
      lessonPosition: params.lessonPosition,
    }),
    ...(params.signal ? { signal: params.signal } : {}),
  });

  const prepJson = (await prepRes.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    storagePath?: string;
    mimeType?: string;
  } | null;

  if (!prepRes.ok || !prepJson?.ok || !prepJson.storagePath) {
    throw new Error(prepJson?.error || "You are not authorized to upload videos to this course.");
  }

  const storagePath = prepJson.storagePath;
  const resolvedMime = prepJson.mimeType || check.mimeType;
  const live = getLiveSupabaseConfig(token);

  if (live) {
    await uploadViaTusResumable({
      file: params.file,
      storagePath,
      mimeType: resolvedMime,
      token,
      supabaseUrl: live.url,
      anonKey: live.anonKey,
      onProgress: params.onProgress,
      signal: params.signal,
    });
    return {
      storagePath,
      videoRef: toStoredCourseVideoRef(storagePath),
      fileSize: params.file.size,
      mimeType: resolvedMime,
    };
  }

  return uploadViaServerXhr({
    file: params.file,
    courseId: params.courseId,
    storagePath,
    mimeType: resolvedMime,
    lessonPosition: params.lessonPosition,
    token,
    onProgress: params.onProgress,
    signal: params.signal,
  });
}

export async function attachUploadedVideoToCourse(params: {
  courseId: string;
  courseStatus?: "draft" | "published" | "archived" | undefined;
  courseInstructorId?: string | null | undefined;
  file: File;
  lessonTitle: string;
  lessonDescription?: string;
  moduleTitle?: string;
  position: number;
  durationSeconds: number | null;
  published?: boolean;
  isFreePreview?: boolean | null;
  onProgress?: ((p: VideoUploadProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
}): Promise<{ lessonId: string; storagePath: string }> {
  const uploaded = await uploadVideoFileToStorage({
    courseId: params.courseId,
    file: params.file,
    lessonPosition: params.position,
    onProgress: params.onProgress,
    signal: params.signal,
  });

  const durationMinutes =
    params.durationSeconds && params.durationSeconds > 0
      ? Math.max(1, Math.round(params.durationSeconds / 60))
      : 1;

  try {
    const { data: createdLesson, error: lessonErr } = await supabase
      .from("lessons")
      .insert({
        course_id: params.courseId,
        title: params.lessonTitle.trim(),
        description: params.lessonDescription?.trim() || null,
        position: params.position,
        duration_minutes: durationMinutes,
      })
      .select("id")
      .single();

    if (lessonErr || !createdLesson?.id) {
      throw new Error(lessonErr?.message || "Could not create lesson record.");
    }

    const { error: mediaErr } = await supabase.from("lesson_media").insert({
      lesson_id: createdLesson.id,
      video_url: uploaded.videoRef,
    });

    if (mediaErr) {
      await supabase.from("lessons").delete().eq("id", createdLesson.id);
      throw new Error(mediaErr.message || "Could not save lesson video reference.");
    }

    const token = await getVideoAuthToken();
    const metaRes = await fetch("/api/course-videos/metadata", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        courseId: params.courseId,
        lessonId: createdLesson.id,
        lessonTitle: params.lessonTitle.trim(),
        moduleTitle: params.moduleTitle?.trim() || "",
        originalFilename: params.file.name,
        storagePath: uploaded.storagePath,
        fileSize: uploaded.fileSize,
        mimeType: uploaded.mimeType,
        durationSeconds: params.durationSeconds,
        position: params.position,
        published: params.published ?? true,
        isFreePreview: params.isFreePreview ?? null,
        courseStatus: params.courseStatus,
        courseInstructorId: params.courseInstructorId,
      }),
    });

    if (!metaRes.ok) {
      const errJson = (await metaRes.json().catch(() => null)) as { error?: string } | null;
      await supabase.from("lesson_media").delete().eq("lesson_id", createdLesson.id);
      await supabase.from("lessons").delete().eq("id", createdLesson.id);
      throw new Error(errJson?.error || "Could not store video metadata.");
    }

    return { lessonId: createdLesson.id, storagePath: uploaded.storagePath };
  } catch (err) {
    await cleanupOrphanedVideoObject(uploaded.storagePath);
    throw err;
  }
}

export async function replaceLessonVideoFile(params: {
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  position: number;
  file: File;
  durationSeconds: number | null;
  oldStoragePath?: string | null;
  onProgress?: ((p: VideoUploadProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
}): Promise<{ storagePath: string }> {
  const uploaded = await uploadVideoFileToStorage({
    courseId: params.courseId,
    file: params.file,
    lessonPosition: params.position,
    onProgress: params.onProgress,
    signal: params.signal,
  });

  try {
    const { data: existingMedia } = await supabase
      .from("lesson_media")
      .select("lesson_id")
      .eq("lesson_id", params.lessonId)
      .maybeSingle();

    const mediaResult = existingMedia
      ? await supabase
          .from("lesson_media")
          .update({ video_url: uploaded.videoRef })
          .eq("lesson_id", params.lessonId)
      : await supabase.from("lesson_media").insert({
          lesson_id: params.lessonId,
          video_url: uploaded.videoRef,
        });

    if (mediaResult.error) {
      throw new Error(mediaResult.error.message);
    }

    if (params.durationSeconds && params.durationSeconds > 0) {
      await supabase
        .from("lessons")
        .update({ duration_minutes: Math.max(1, Math.round(params.durationSeconds / 60)) })
        .eq("id", params.lessonId);
    }

    const token = await getVideoAuthToken();
    const metaRes = await fetch("/api/course-videos/metadata", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: "update",
        courseId: params.courseId,
        lessonId: params.lessonId,
        lessonTitle: params.lessonTitle,
        originalFilename: params.file.name,
        storagePath: uploaded.storagePath,
        fileSize: uploaded.fileSize,
        mimeType: uploaded.mimeType,
        durationSeconds: params.durationSeconds,
        position: params.position,
      }),
    });

    if (!metaRes.ok) {
      const errJson = (await metaRes.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errJson?.error || "Could not update video metadata.");
    }

    // Delete old video ONLY after new upload and DB/metadata save succeeded
    if (params.oldStoragePath && params.oldStoragePath !== uploaded.storagePath) {
      await cleanupOrphanedVideoObject(params.oldStoragePath);
    }

    return { storagePath: uploaded.storagePath };
  } catch (err) {
    await cleanupOrphanedVideoObject(uploaded.storagePath);
    throw err;
  }
}

export async function fetchCourseVideoMetadata(
  courseId: string,
): Promise<CourseVideoMetadataItem[]> {
  const token = await getVideoAuthToken();
  const res = await fetch(`/api/course-videos/metadata?courseId=${encodeURIComponent(courseId)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as { items?: CourseVideoMetadataItem[] } | null;
  return data?.items ?? [];
}

export async function updateLessonVideoMetadata(
  payload: Record<string, unknown>,
): Promise<void> {
  const token = await getVideoAuthToken();
  const res = await fetch("/api/course-videos/metadata", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(err?.error || "Could not update lesson metadata.");
  }
}

export async function deleteCourseLessonAndVideo(params: {
  courseId: string;
  lessonId: string;
}): Promise<void> {
  await supabase.from("lesson_media").delete().eq("lesson_id", params.lessonId);
  const { error } = await supabase.from("lessons").delete().eq("id", params.lessonId);
  if (error) throw new Error(error.message);

  const token = await getVideoAuthToken();
  await fetch(
    `/api/course-videos/metadata?lessonId=${encodeURIComponent(params.lessonId)}&courseId=${encodeURIComponent(
      params.courseId,
    )}`,
    {
      method: "DELETE",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  ).catch(() => {});
}

export async function reorderCourseLessons(params: {
  courseId: string;
  orderedLessonIds: string[];
}): Promise<void> {
  for (let i = 0; i < params.orderedLessonIds.length; i += 1) {
    const lessonId = params.orderedLessonIds[i]!;
    const { error } = await supabase
      .from("lessons")
      .update({ position: i + 1 })
      .eq("id", lessonId);
    if (error) throw new Error(error.message);
  }

  await updateLessonVideoMetadata({
    action: "reorder",
    courseId: params.courseId,
    orderedLessonIds: params.orderedLessonIds,
  });
}

export async function fetchAuthorizedLessonPlaybackUrl(params: {
  lessonId: string;
  courseId?: string | null | undefined;
}): Promise<{
  url: string;
  expiresIn: number | null;
  mimeType: string;
  durationSeconds: number | null;
}> {
  const token = await getVideoAuthToken();
  if (!token) {
    throw new Error("Sign in required to watch lesson videos.");
  }

  const qs = new URLSearchParams({ lessonId: params.lessonId });
  if (params.courseId) qs.set("courseId", params.courseId);

  const res = await fetch(`/api/course-videos/play?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    url?: string;
    expiresIn?: number | null;
    mimeType?: string;
    durationSeconds?: number | null;
  } | null;

  if (!res.ok || !data?.ok || !data.url) {
    throw new Error(data?.error || "You do not have access to play this lesson video.");
  }

  return {
    url: data.url,
    expiresIn: data.expiresIn ?? null,
    mimeType: data.mimeType || "video/mp4",
    durationSeconds: data.durationSeconds ?? null,
  };
}
