import type { RelevanceDecision } from "./types";

const PROMPT_VERSION = "v1";

type CachedEntry = {
  decision: RelevanceDecision;
  expiresAt: number;
};

const decisionCache = new Map<string, CachedEntry>();

function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

export function getCacheKey(videoId: string, courseTitle: string, courseDescription?: string | null): string {
  const contentHash = simpleHash(`${courseTitle.trim()}:${(courseDescription ?? "").trim()}`);
  return `${videoId}:${contentHash}:${PROMPT_VERSION}`;
}

export function getCachedDecision(videoId: string, courseTitle: string, courseDescription?: string | null): RelevanceDecision | null {
  const key = getCacheKey(videoId, courseTitle, courseDescription);
  const entry = decisionCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    decisionCache.delete(key);
    return null;
  }
  return entry.decision;
}

export function setCachedDecision(videoId: string, courseTitle: string, courseDescription: string | null | undefined, decision: RelevanceDecision, ttlSeconds = 86400): void {
  const key = getCacheKey(videoId, courseTitle, courseDescription);
  const expiresAt = Date.now() + ttlSeconds * 1000;
  decisionCache.set(key, { decision, expiresAt });
}

// Global list cache per courseId & playlist hash
const listCache = new Map<string, { list: unknown[]; expiresAt: number }>();

export function getCachedList<T>(courseId: string, fingerprint: string): T[] | null {
  const key = `${courseId}:${fingerprint}`;
  const entry = listCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    listCache.delete(key);
    return null;
  }
  return entry.list as T[];
}

export function setCachedList<T>(courseId: string, fingerprint: string, list: T[], ttlSeconds = 86400): void {
  const key = `${courseId}:${fingerprint}`;
  listCache.set(key, { list, expiresAt: Date.now() + ttlSeconds * 1000 });
}

export function clearRelevanceCache(): void {
  decisionCache.clear();
  listCache.clear();
}
