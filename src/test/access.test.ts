import { describe, expect, it } from "vitest";
import {
  FREE_LESSON_LIMIT,
  PRO_PRICE_ETB,
  formatETB,
  hasFreeCreatorAccess,
  isLessonLocked,
} from "@/lib/access";

describe("course access rules", () => {
  it("allows exactly one free preview video per course", () => {
    expect(FREE_LESSON_LIMIT).toBe(1);
    expect(isLessonLocked(0, { unlocked: false, signedIn: true })).toBe(false);
    expect(isLessonLocked(1, { unlocked: false, signedIn: true })).toBe(true);
    expect(isLessonLocked(4, { unlocked: false, signedIn: true })).toBe(true);
  });

  it("unlocks every video once the course is paid for", () => {
    expect(isLessonLocked(9, { unlocked: true, signedIn: true })).toBe(false);
  });

  it("locks all videos for visitors who are not logged in", () => {
    expect(isLessonLocked(0, { unlocked: false, signedIn: false })).toBe(true);
  });

  it("prices Ezana Pro at ETB 1,000 per course", () => {
    expect(PRO_PRICE_ETB).toBe(1000);
    expect(formatETB()).toBe("ETB 1,000");
  });

  it("grants Owner, Admin, and Instructor free unrestricted access to Pro lessons without payment", () => {
    for (const role of ["owner", "admin", "instructor"] as const) {
      expect(hasFreeCreatorAccess([role])).toBe(true);
      expect(isLessonLocked(12, { unlocked: false, signedIn: true, roles: [role] })).toBe(false);
      expect(
        isLessonLocked(12, {
          unlocked: false,
          signedIn: true,
          roles: [role],
          isFreePreview: false,
        }),
      ).toBe(false);
    }
    for (const role of ["student", "parent"] as const) {
      expect(hasFreeCreatorAccess([role])).toBe(false);
      expect(isLessonLocked(1, { unlocked: false, signedIn: true, roles: [role] })).toBe(true);
      expect(
        isLessonLocked(1, {
          unlocked: false,
          signedIn: true,
          roles: [role],
          isFreePreview: false,
        }),
      ).toBe(true);
    }
  });

  it("honors explicit video preview metadata for students", () => {
    expect(
      isLessonLocked(12, { unlocked: false, signedIn: true, isFreePreview: true }),
    ).toBe(false);
    expect(
      isLessonLocked(0, { unlocked: false, signedIn: true, isFreePreview: false }),
    ).toBe(true);
  });
});
