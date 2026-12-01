import type { RelevantVideoInput } from "./types";

function tokenize(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);
  return new Set(cleaned);
}

export type HeuristicResult = {
  score: number;
  confident: boolean;
  reason: string;
};

export function preCheckVideoRelevance(
  courseTitle: string,
  courseDescription: string | null | undefined,
  video: RelevantVideoInput,
  threshold = 70,
): HeuristicResult {
  const courseTokens = tokenize(`${courseTitle} ${courseDescription ?? ""}`);
  const videoTokens = tokenize(`${video.title} ${video.description ?? ""} ${(video.tags ?? []).join(" ")}`);

  if (courseTokens.size === 0 || videoTokens.size === 0) {
    return { score: 50, confident: false, reason: "Insufficient tokens for heuristic pre-check." };
  }

  let intersectionCount = 0;
  for (const token of videoTokens) {
    if (courseTokens.has(token)) {
      intersectionCount++;
    }
  }

  // Jaccard-like or overlap ratio
  const ratio = intersectionCount / Math.min(courseTokens.size, videoTokens.size);
  const estimatedScore = Math.min(100, Math.round(ratio * 120 + 20));

  // Also check title exact keyword match or common educational terms (intro, recap, Q&A, setup)
  const lowerTitle = video.title.toLowerCase();
  const lowerCourse = courseTitle.toLowerCase();

  const isIntroOrRecap =
    /\b(intro|introduction|overview|setup|welcome|recap|summary|conclusion|q&a|qa|walkthrough|practice|exercise)\b/i.test(
      lowerTitle,
    );

  if (lowerCourse.split(/\s+/).some((w) => w.length > 3 && lowerTitle.includes(w))) {
    return { score: Math.max(estimatedScore, 85), confident: true, reason: "Strong keyword match with course title." };
  }

  if (isIntroOrRecap) {
    return { score: Math.max(estimatedScore, 75), confident: false, reason: "Legitimate course component (intro/recap/walkthrough)." };
  }

  if (estimatedScore >= threshold + 15) {
    return { score: estimatedScore, confident: true, reason: "High semantic keyword overlap." };
  }

  if (estimatedScore <= threshold - 25) {
    return { score: estimatedScore, confident: true, reason: "Low keyword overlap; needs AI check." };
  }

  return { score: estimatedScore, confident: false, reason: "Borderline overlap; defer to AI judgment." };
}
