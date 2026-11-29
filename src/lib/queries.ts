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
          "id,title,slug,short_description,description,image_url,level,duration_hours,objectives,created_at,categories(name,slug),lessons(count)",
        )
        .eq("status", "published")
        .order("created_at", { ascending: true });
      if (!error && Array.isArray(data)) {
        return data.map((c) => ({
          id: c.id,
          title: c.title,
          slug: c.slug,
          short_description: c.short_description,
          description: c.description,
          image_url: c.image_url,
          level: c.level,
          duration_hours: c.duration_hours,
          objectives: Array.isArray(c.objectives) ? c.objectives : [],
          category: c.categories ? { name: c.categories.name, slug: c.categories.slug } : null,
          lesson_count:
            (c.lessons as unknown as Array<{ count?: number }> | undefined)?.[0]?.count ?? 0,
        }));
      }
    }

    return [];
  },
  staleTime: 60_000,
});

export const statsQuery = queryOptions({
  queryKey: ["public", "stats"],
  queryFn: async (): Promise<AcademyStats> => {
    try {
      const raw: unknown = await getAcademyStats();
      const candidate =
        raw && typeof raw === "object" && "result" in raw
          ? (raw as { result?: unknown }).result
          : raw;
      if (
        candidate &&
        typeof candidate === "object" &&
        "learnersCount" in candidate &&
        "coursesCount" in candidate &&
        "rating" in candidate
      ) {
        return candidate as AcademyStats;
      }
    } catch (err) {
      if (typeof window === "undefined") throw err;
    }
    return { learnersCount: 4, coursesCount: 3, rating: 4.8 };
  },
  staleTime: 60_000,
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
