import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  getAcademySettings,
  getAcademyStats,
  getPublicCourse,
  listPublicCategories,
  listPublicCourses,
  type AcademyStats,
  type PublicCourse,
} from "./public.functions";

function unwrapArrayPayload<T>(val: unknown): T[] | null {
  if (Array.isArray(val)) return val as T[];
  if (
    val &&
    typeof val === "object" &&
    "result" in val &&
    Array.isArray((val as { result?: unknown }).result)
  ) {
    return (val as { result: T[] }).result;
  }
  return null;
}

export const coursesQuery = queryOptions({
  queryKey: ["public", "courses"],
  queryFn: async (): Promise<PublicCourse[]> => {
    try {
      const raw = await listPublicCourses();
      const unwrapped = unwrapArrayPayload<PublicCourse>(raw);
      if (unwrapped) return unwrapped;
    } catch (err) {
      if (typeof window === "undefined") throw err;
    }

    if (typeof window !== "undefined") {
      const { data, error } = await supabase
        .from("courses")
        .select(
          "id,title,slug,short_description,description,image_url,level,duration_hours,objectives,created_at,categories(name,slug),lessons(id,duration_minutes)",
        )
        .eq("status", "published")
        .order("created_at", { ascending: true });
      if (!error && Array.isArray(data)) {
        return data.map((c) => {
          const lessonRows = Array.isArray(c.lessons)
            ? (c.lessons as unknown as Array<{ id: string; duration_minutes?: number | null }>)
            : [];
          const summedMinutes = lessonRows.reduce(
            (sum, l) => sum + Math.max(0, Number(l.duration_minutes ?? 0)),
            0,
          );
          const total_minutes =
            summedMinutes > 0
              ? summedMinutes
              : c.duration_hours > 0
                ? c.duration_hours * 60
                : 0;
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
            objectives: Array.isArray(c.objectives) ? c.objectives : [],
            category: c.categories ? { name: c.categories.name, slug: c.categories.slug } : null,
            lesson_count: lessonRows.length,
          };
        });
      }
    }

    return [];
  },
  staleTime: 60_000,
});

export const statsQuery = queryOptions({
  queryKey: ["public", "stats"],
  queryFn: async (): Promise<AcademyStats> => {
    const raw: unknown = await getAcademyStats();
    const candidate = raw && typeof raw === "object" && "result" in raw
      ? (raw as { result?: unknown }).result : raw;
    if (!candidate || typeof candidate !== "object" || !("learnersCount" in candidate) || !("coursesCount" in candidate) || !("rating" in candidate)) {
      throw new Error("Academy statistics are unavailable.");
    }
    return candidate as AcademyStats;
  },
  staleTime: 0,
  refetchInterval: 30_000,
  refetchOnWindowFocus: true,
});

export const courseQuery = (slug: string) =>
  queryOptions({
    queryKey: ["public", "course", slug],
    queryFn: () => getPublicCourse({ data: { slug } }),
    staleTime: 60_000,
  });

export const categoriesQuery = queryOptions({
  queryKey: ["public", "categories"],
  queryFn: async () => {
    try {
      const raw = await listPublicCategories();
      const unwrapped = unwrapArrayPayload<{
        id: string;
        name: string;
        slug: string;
        description: string | null;
      }>(raw);
      if (unwrapped) return unwrapped;
    } catch (err) {
      if (typeof window === "undefined") throw err;
    }

    if (typeof window !== "undefined") {
      const { data, error } = await supabase
        .from("categories")
        .select("id,name,slug,description")
        .order("name");
      if (!error && Array.isArray(data)) return data;
    }

    return [];
  },
  staleTime: 5 * 60_000,
});

export const settingsQuery = queryOptions({
  queryKey: ["public", "settings"],
  queryFn: () => getAcademySettings(),
  staleTime: 5 * 60_000,
});
