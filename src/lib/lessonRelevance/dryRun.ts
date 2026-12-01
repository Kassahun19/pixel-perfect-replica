import { filterRelevantLessons } from "./index";
import type { RelevantVideoInput } from "./types";

export async function dryRunCourseFilter(courseTitle: string, description: string, videos: RelevantVideoInput[]) {
  console.info(`=== DRY RUN RELEVANCE FILTER FOR: "${courseTitle}" ===`);
  const originalEnv = process.env["VIDEO_RELEVANCE_FILTER"];
  process.env["VIDEO_RELEVANCE_FILTER"] = "on";

  try {
    const filtered = await filterRelevantLessons({
      courseId: "dry-run-course-1",
      courseTitle,
      courseDescription: description,
      videos,
    });

    const filteredIds = new Set(filtered.map((v) => v.id));
    for (const v of videos) {
      const kept = filteredIds.has(v.id);
      console.info(`- [${kept ? "KEPT" : "REMOVED"}] ${v.title} (ID: ${v.id})`);
    }
    return filtered;
  } finally {
    process.env["VIDEO_RELEVANCE_FILTER"] = originalEnv;
  }
}
