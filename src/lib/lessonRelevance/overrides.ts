import type { CourseOverrideRule } from "./types";

const courseOverrides = new Map<string, CourseOverrideRule>();

export function setCourseOverrides(courseId: string, rule: CourseOverrideRule): void {
  courseOverrides.set(courseId, rule);
}

export function getCourseOverrides(courseId: string): CourseOverrideRule | undefined {
  return courseOverrides.get(courseId);
}

export function checkVideoOverride(courseId: string, videoId: string): "include" | "exclude" | null {
  const rule = courseOverrides.get(courseId);
  if (!rule) return null;
  if (rule.alwaysInclude?.includes(videoId)) return "include";
  if (rule.alwaysExclude?.includes(videoId)) return "exclude";
  return null;
}
