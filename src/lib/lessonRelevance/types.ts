export type RelevantVideoInput = {
  id: string;
  title: string;
  description?: string | null;
  durationSeconds?: number;
  durationMinutes?: number;
  tags?: string[];
  [key: string]: unknown;
};

export type RelevanceDecision = {
  videoId: string;
  score: number;
  relevant: boolean;
  reason: string;
  source: "override" | "heuristic_pass" | "heuristic_reject" | "ai" | "fallback";
};

export type CourseOverrideRule = {
  alwaysInclude?: string[];
  alwaysExclude?: string[];
};

export type FilterOptions = {
  courseId: string;
  courseTitle: string;
  courseDescription?: string | null;
  videos: RelevantVideoInput[];
  threshold?: number;
  timeoutMs?: number;
};
