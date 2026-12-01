import type { RelevantVideoInput, FilterOptions, RelevanceDecision } from "./types";
import { getCachedDecision, setCachedDecision, getCachedList, setCachedList } from "./cache";
import { checkVideoOverride } from "./overrides";
import { preCheckVideoRelevance } from "./heuristic";
import { evaluateVideosBatchWithAI } from "./agent";

function isFeatureFlagOn(): boolean {
  const envVal = (typeof process !== "undefined" && process.env["VIDEO_RELEVANCE_FILTER"]) || "off";
  return ["on", "true", "1", "yes"].includes(envVal.toLowerCase().trim());
}

function getEnvNumber(name: string, defaultVal: number): number {
  if (typeof process === "undefined" || !process.env[name]) return defaultVal;
  const num = Number(process.env[name]);
  return Number.isFinite(num) ? num : defaultVal;
}

export async function filterRelevantLessons(options: FilterOptions): Promise<RelevantVideoInput[]> {
  const { courseId, courseTitle, courseDescription, videos } = options;

  if (!videos || videos.length === 0) return [];
  if (!isFeatureFlagOn()) return videos;

  const threshold = options.threshold ?? getEnvNumber("RELEVANCE_THRESHOLD", 70);
  const timeoutMs = options.timeoutMs ?? getEnvNumber("FILTER_TIMEOUT_MS", 8000);
  const ttlSeconds = getEnvNumber("CACHE_TTL", 86400);

  // Fingerprint for entire list cache
  const videoIdsHash = videos.map((v) => v.id).join(",");
  const cachedList = getCachedList<RelevantVideoInput>(courseId, videoIdsHash);
  if (cachedList) {
    console.info(`[RelevanceFilter] Course ${courseId}: Cache hit for entire video list (${cachedList.length} videos).`);
    return cachedList;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const decisions: RelevanceDecision[] = [];
    const pendingAiVideos: RelevantVideoInput[] = [];
    const pendingAiIndices: number[] = [];

    // Step 1: Check overrides, cache, and heuristic pre-check
    for (let i = 0; i < videos.length; i++) {
      const video = videos[i]!;
      const override = checkVideoOverride(courseId, video.id);

      if (override === "include") {
        decisions[i] = {
          videoId: video.id,
          score: 100,
          relevant: true,
          reason: "Manual override: always include.",
          source: "override",
        };
        continue;
      }
      if (override === "exclude") {
        decisions[i] = {
          videoId: video.id,
          score: 0,
          relevant: false,
          reason: "Manual override: always exclude.",
          source: "override",
        };
        continue;
      }

      const cachedDecision = getCachedDecision(video.id, courseTitle, courseDescription);
      if (cachedDecision) {
        decisions[i] = cachedDecision;
        continue;
      }

      const preCheck = preCheckVideoRelevance(courseTitle, courseDescription, video, threshold);
      // If heuristic is confident and well above or below threshold, use it without AI call
      if (preCheck.confident) {
        const relevant = preCheck.score >= threshold;
        const decision: RelevanceDecision = {
          videoId: video.id,
          score: preCheck.score,
          relevant,
          reason: preCheck.reason,
          source: relevant ? "heuristic_pass" : "heuristic_reject",
        };
        setCachedDecision(video.id, courseTitle, courseDescription, decision, ttlSeconds);
        decisions[i] = decision;
        continue;
      }

      // Otherwise, queue for AI batch evaluation
      pendingAiVideos.push(video);
      pendingAiIndices.push(i);
    }

    // Step 2: Batch evaluate pending videos with AI
    if (pendingAiVideos.length > 0) {
      const batchSize = 15;
      for (let b = 0; b < pendingAiVideos.length; b += batchSize) {
        const batchVideos = pendingAiVideos.slice(b, b + batchSize);
        const batchIndices = pendingAiIndices.slice(b, b + batchSize);

        const aiResults = await evaluateVideosBatchWithAI(
          courseTitle,
          courseDescription,
          batchVideos,
          threshold,
          controller.signal,
        );

        for (let j = 0; j < aiResults.length; j++) {
          const res = aiResults[j]!;
          const originalIdx = batchIndices[j]!;
          // Tolerance for legitimate lessons: if score within 10 points of threshold, KEEP video
          if (!res.relevant && res.score >= threshold - 10) {
            res.relevant = true;
            res.reason = `${res.reason} (Retained due to borderline threshold tolerance).`;
            res.source = "ai";
          }

          setCachedDecision(res.videoId, courseTitle, courseDescription, res, ttlSeconds);
          decisions[originalIdx] = res;
        }
      }
    }

    clearTimeout(timeoutId);

    const kept: RelevantVideoInput[] = [];
    let cacheHits = 0;
    let fallbackUsed = 0;
    const removedLog: Array<{ id: string; title: string; score: number; reason: string }> = [];

    for (let i = 0; i < videos.length; i++) {
      const video = videos[i]!;
      const decision = decisions[i];
      if (!decision || decision.relevant) {
        kept.push(video);
      } else {
        removedLog.push({
          id: video.id,
          title: video.title,
          score: decision.score,
          reason: decision.reason,
        });
      }
      if (decision?.source === "ai" || decision?.source === "heuristic_pass" || decision?.source === "heuristic_reject") {
        cacheHits++;
      }
      if (decision?.source === "fallback") {
        fallbackUsed++;
      }
    }

    console.info(
      `[RelevanceFilter] Course "${courseTitle}" (${courseId}): Total=${videos.length}, Kept=${kept.length}, Removed=${removedLog.length}, CacheHits=${cacheHits}, Fallbacks=${fallbackUsed}`,
    );
    if (removedLog.length > 0) {
      console.info(`[RelevanceFilter] Removed videos audit:`, JSON.stringify(removedLog, null, 2));
    }

    setCachedList(courseId, videoIdsHash, kept, ttlSeconds);
    return kept;
  } catch (err) {
    clearTimeout(timeoutId);
    console.warn(`[RelevanceFilter] Timeout or error during filtering for course ${courseId}. Failing open to original list. Error:`, err);
    return videos; // Fail open
  }
}
