/** Business rules for course access and pricing. */
export const FREE_LESSON_LIMIT = 1;
export const PRO_PRICE_ETB = 218;
export const CURRENCY = "ETB";
export const FREE_CREATOR_ROLES = ["owner", "admin", "instructor"] as const;

/** Owner, Admin, and Instructor automatically get unrestricted free access to all courses. */
export function hasFreeCreatorAccess(roles: readonly string[] | null | undefined): boolean {
  if (!roles || roles.length === 0) return false;
  return roles.some((r) => r === "owner" || r === "admin" || r === "instructor");
}

/** `index` is the zero-based position of a lesson inside its course, ordered by position. */
export function isFreeLesson(index: number): boolean {
  return index >= 0 && index < FREE_LESSON_LIMIT;
}

export function isLessonLocked(
  index: number,
  opts: {
    unlocked: boolean;
    signedIn: boolean;
    roles?: readonly string[] | undefined;
    isFreePreview?: boolean | null | undefined;
  },
): boolean {
  if (!opts.signedIn) return true;
  // Creator access always wins, including when video metadata marks a lesson as Pro-only.
  if (opts.unlocked || hasFreeCreatorAccess(opts.roles)) return false;
  if (opts.isFreePreview === true) return false;
  if (opts.isFreePreview === false) return true;
  return !isFreeLesson(index);
}

export function formatETB(amount: number = PRO_PRICE_ETB): string {
  return `${CURRENCY} ${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}
