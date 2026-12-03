import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { createMockSupabaseClient, warnMockOnce } from "@/integrations/supabase/mock";
import {
  isCourseFree,
  resolveCoursePriceEtb,
  sortCoursesByOrder,
} from "@/lib/access";
import { replaceChannelBranding } from "@/lib/youtube";
import { filterRelevantLessons } from "@/lib/lessonRelevance";

function publicClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) {
    warnMockOnce("public.functions");
    return createMockSupabaseClient();
  }
  const isOpaque = key.startsWith("sb_publishable_") || key.startsWith("sb_secret_");
  const shim: typeof fetch = (input, init) => {
    const headers = new Headers(init?.headers);
    if (isOpaque && headers.get("Authorization") === `Bearer ${key}`)
      headers.delete("Authorization");
    headers.set("apikey", key);
    return fetch(input, { ...init, headers });
  };
  return createClient<Database>(url, key, {
    global: { fetch: shim },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

export type PublicCourse = {
  id: string;
  title: string;
  slug: string;
  short_description: string;
  description: string;
  image_url: string | null;
  level: string;
  duration_hours: number;
  total_minutes?: number;
  objectives: string[];
  category: { name: string; slug: string } | null;
  lesson_count: number;
  price_etb?: number;
  is_free?: boolean;
};

export const listPublicCourses = createServerFn({ method: "GET" }).handler(async () => {
  const sb = publicClient();
  const { data, error } = await sb
    .from("courses")
    .select(
      "id,title,slug,short_description,description,image_url,level,duration_hours,objectives,created_at,categories(name,slug),lessons(id,duration_minutes)",
    )
    .eq("status", "published")
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  const { listVideoMetadataForCourse } = await import("@/lib/course-videos/store.server");
  const { getOwnerWorkspaceState } = await import("@/lib/owner/store.server");
  const workspace = getOwnerWorkspaceState();

  const mapped = (data ?? []).map((c) => {
    const lessonRows = Array.isArray(c.lessons)
      ? (c.lessons as unknown as Array<{ id: string; duration_minutes?: number | null }>)
      : [];
    const metaByLesson = new Map(
      listVideoMetadataForCourse(c.id).map((m) => [m.lessonId, m]),
    );
    const visibleLessons = lessonRows.filter((l) => metaByLesson.get(l.id)?.published !== false);
    const totalSeconds = visibleLessons.reduce((sum, l) => {
      const meta = metaByLesson.get(l.id);
      const mins = Math.max(0, Number(l.duration_minutes ?? 0));
      if (mins > 0) return sum + mins * 60;
      if (meta?.durationSeconds && meta.durationSeconds > 0) return sum + meta.durationSeconds;
      return sum;
    }, 0);
    const computedMinutes = totalSeconds > 0 ? Math.max(1, Math.round(totalSeconds / 60)) : 0;
    const total_minutes =
      computedMinutes > 0 ? computedMinutes : c.duration_hours > 0 ? c.duration_hours * 60 : 0;
    const extMeta = workspace.courseMeta[c.id];
    const is_free = isCourseFree(extMeta?.priceEtb, extMeta?.pricingType);
    const price_etb = resolveCoursePriceEtb(extMeta?.priceEtb, extMeta?.pricingType);

    return {
      id: c.id,
      title: c.title,
      slug: c.slug,
      short_description: c.short_description,
      description: c.description,
      image_url: c.image_url,
      level: c.level,
      duration_hours: total_minutes >= 60 ? Math.round(total_minutes / 60) : c.duration_hours,
      total_minutes,
      objectives: c.objectives,
      category: c.categories ? { name: c.categories.name, slug: c.categories.slug } : null,
      lesson_count: visibleLessons.length,
      price_etb,
      is_free,
    };
  }) as PublicCourse[];

  return sortCoursesByOrder(mapped, workspace.courseOrder);
});

export const getPublicCourse = createServerFn({ method: "GET" })
  .inputValidator((d: { slug: string }) => z.object({ slug: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const sb = publicClient();
    const { data: c, error } = await sb
      .from("courses")
      .select(
        "id,title,slug,short_description,description,image_url,level,duration_hours,objectives,instructor_id,categories(name,slug)",
      )
      .eq("slug", data.slug)
      .eq("status", "published")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!c) return null;
    const { data: lessons } = await sb
      .from("lessons")
      .select("id,title,position,duration_minutes")
      .eq("course_id", c.id)
      .order("position")
      .order("id");
    const { listVideoMetadataForCourse } = await import("@/lib/course-videos/store.server");
    const metaByLesson = new Map(
      listVideoMetadataForCourse(c.id).map((m) => [m.lessonId, m]),
    );
    const fetchedLessons = (lessons ?? [])
      .filter((lesson) => metaByLesson.get(lesson.id)?.published !== false)
      .map((lesson) => {
        const meta = metaByLesson.get(lesson.id);
        const durationMinutes =
          lesson.duration_minutes > 0
            ? lesson.duration_minutes
            : meta?.durationSeconds && meta.durationSeconds > 0
              ? Math.max(1, Math.round(meta.durationSeconds / 60))
              : lesson.duration_minutes;
        return {
          ...lesson,
          duration_minutes: durationMinutes,
          title: replaceChannelBranding(lesson.title),
          description: meta?.originalFilename ?? null,
        };
      });
    const FLAG_ON = ["on", "true", "1", "yes"].includes(
      (process.env["VIDEO_RELEVANCE_FILTER"] ?? "off").toLowerCase().trim(),
    );
    const videos = fetchedLessons;
    const filteredLessons = FLAG_ON
      ? await filterRelevantLessons({
          courseId: c.id,
          courseTitle: c.title,
          courseDescription: c.description,
          videos,
        })
      : videos;
    const visibleIds = new Set(filteredLessons.map((lesson) => lesson.id));
    const resolvedLessons = fetchedLessons.filter((lesson) => visibleIds.has(lesson.id));

    const { getOwnerWorkspaceState } = await import("@/lib/owner/store.server");
    const extMeta = getOwnerWorkspaceState().courseMeta[c.id];
    const is_free = isCourseFree(extMeta?.priceEtb, extMeta?.pricingType);
    const price_etb = resolveCoursePriceEtb(extMeta?.priceEtb, extMeta?.pricingType);

    return {
      course: {
        ...c,
        category: c.categories ? { name: c.categories.name, slug: c.categories.slug } : null,
        price_etb,
        is_free,
      },
      lessons: resolvedLessons,
    };
  });

export const listPublicCategories = createServerFn({ method: "GET" }).handler(async () => {
  const sb = publicClient();
  const { data, error } = await sb
    .from("categories")
    .select("id,name,slug,description")
    .order("name");
  if (error) throw new Error(error.message);
  return data ?? [];
});

export type AcademyStats = {
  learnersCount: number;
  coursesCount: number;
  rating: number | null;
};

export const getAcademyStats = createServerFn({ method: "GET" }).handler(async (): Promise<AcademyStats> => {
  // Privileged aggregate only: private role rows remain inaccessible to visitors.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("academy_public_stats");
  if (error) throw new Error(error.message);
  const stats = data?.[0];
  if (!stats) throw new Error("Academy statistics are unavailable.");
  return {
    learnersCount: Number(stats.learners_count),
    coursesCount: Number(stats.courses_count),
    rating: stats.rating === null ? null : Number(stats.rating),
  };
});

export type PublicAcademyProfile = {
  name: string;
  tagline: string;
  description: string;
  email: string;
  address: string;
  website: string | null;
  facebook: string | null;
  telegram: string | null;
  youtube: string | null;
  linkedin: string | null;
};

export const getAcademySettings = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicAcademyProfile | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("academy_settings")
      .select("name,tagline,description,email,address,website,facebook,telegram,youtube,linkedin")
      .eq("id", 1)
      .maybeSingle();
    return data ?? null;
  },
);
