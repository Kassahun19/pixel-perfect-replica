import { z } from "zod";

export const courseRatingInput = z.object({
  courseId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
});