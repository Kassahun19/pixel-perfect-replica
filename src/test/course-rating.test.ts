import { describe, expect, it } from "vitest";
import { courseRatingInput } from "@/lib/course-rating";

const courseId = "00000000-0000-4000-8000-000000000001";
describe("genuine course ratings", () => {
  it("accepts the full 1–5 star range", () => {
    for (const rating of [1, 2, 3, 4, 5]) expect(courseRatingInput.parse({ courseId, rating }).rating).toBe(rating);
  });
  it("rejects ratings outside the range and partial stars", () => {
    for (const rating of [0, 6, 4.8]) expect(courseRatingInput.safeParse({ courseId, rating }).success).toBe(false);
  });
});