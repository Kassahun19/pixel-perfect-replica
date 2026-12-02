import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { courseRatingInput } from "@/lib/course-rating";

export const getOwnCourseRating = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { courseId: string }) => z.object({ courseId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const [rating, enrollment] = await Promise.all([
      context.supabase.from("course_ratings").select("rating").eq("course_id", data.courseId).eq("user_id", context.userId).maybeSingle(),
      context.supabase.from("enrollments").select("id").eq("course_id", data.courseId).eq("user_id", context.userId).maybeSingle(),
    ]);
    if (rating.error) throw new Error(rating.error.message);
    if (enrollment.error) throw new Error(enrollment.error.message);
    return { rating: rating.data?.rating ?? null, canRate: !!enrollment.data };
  });

export const saveCourseRating = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { courseId: string; rating: number }) => courseRatingInput.parse(input))
  .handler(async ({ data, context }) => {
    // Ownership and enrollment are enforced again by database policies.
    const { data: saved, error } = await context.supabase.from("course_ratings")
      .upsert({ course_id: data.courseId, user_id: context.userId, rating: data.rating }, { onConflict: "user_id,course_id" })
      .select("rating").single();
    if (error) throw new Error(error.message);
    return { rating: saved.rating };
  });