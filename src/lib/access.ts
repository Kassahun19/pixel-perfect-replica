/** Business rules for course access and pricing. */
export const FREE_LESSON_LIMIT = 1;
export const PRO_PRICE_ETB = 1000;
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

export type CoursePricingType = "free" | "paid";

export function isCourseFree(
  priceEtb: number | null | undefined,
  pricingType?: CoursePricingType | null,
): boolean {
  if (pricingType === "free") return true;
  if (pricingType === "paid") return false;
  return typeof priceEtb === "number" && Number.isFinite(priceEtb) && priceEtb <= 0;
}

export function resolveCoursePriceEtb(
  priceEtb: number | null | undefined,
  pricingType?: CoursePricingType | null,
): number {
  if (pricingType === "free") return 0;
  if (typeof priceEtb === "number" && Number.isFinite(priceEtb)) {
    if (priceEtb <= 0) return pricingType === "paid" ? PRO_PRICE_ETB : 0;
    return Math.round(priceEtb);
  }
  return PRO_PRICE_ETB;
}

export function formatETB(amount: number = PRO_PRICE_ETB): string {
  return `${CURRENCY} ${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

export function formatCoursePrice(
  priceEtb: number | null | undefined,
  pricingType?: CoursePricingType | null,
): string {
  if (isCourseFree(priceEtb, pricingType)) return "Free";
  return formatETB(resolveCoursePriceEtb(priceEtb, pricingType));
}

export function sortCoursesByOrder<T extends { id: string }>(
  courses: readonly T[],
  courseOrder?: readonly string[] | null,
): T[] {
  if (!courseOrder || courseOrder.length === 0) return [...courses];
  const orderIndex = new Map<string, number>();
  courseOrder.forEach((id, idx) => {
    if (id && !orderIndex.has(id)) {
      orderIndex.set(id, idx);
    }
  });
  if (orderIndex.size === 0) return [...courses];

  return [...courses].sort((a, b) => {
    const ia = orderIndex.get(a.id);
    const ib = orderIndex.get(b.id);
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return 0;
  });
}

export function mergeSubsetCourseOrder(
  currentOrder: readonly string[],
  reorderedSubset: readonly string[],
): string[] {
  const uniqueSubset: string[] = [];
  const subsetSet = new Set<string>();
  for (const id of reorderedSubset) {
    if (typeof id === "string" && id.trim() && !subsetSet.has(id)) {
      subsetSet.add(id);
      uniqueSubset.push(id);
    }
  }
  if (uniqueSubset.length === 0) return [...currentOrder];

  const merged: string[] = [];
  const seen = new Set<string>();
  let subsetCursor = 0;

  for (const id of currentOrder) {
    if (!id || seen.has(id)) continue;
    if (subsetSet.has(id)) {
      const replacement = uniqueSubset[subsetCursor++];
      if (replacement && !seen.has(replacement)) {
        merged.push(replacement);
        seen.add(replacement);
      }
    } else {
      merged.push(id);
      seen.add(id);
    }
  }

  for (const id of uniqueSubset) {
    if (!seen.has(id)) {
      merged.push(id);
      seen.add(id);
    }
  }

  return merged;
}
