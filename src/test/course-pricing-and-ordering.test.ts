import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PRO_PRICE_ETB,
  formatCoursePrice,
  formatETB,
  isCourseFree,
  mergeSubsetCourseOrder,
  resolveCoursePriceEtb,
  sortCoursesByOrder,
} from "@/lib/access";
import { checkCourseUnlockedForUser } from "@/lib/payments/unlock";
import {
  applyWorkspaceMutation,
  getOwnerWorkspaceState,
  resolvePermissionForMutation,
} from "@/lib/owner/store.server";
import {
  assertInstructorMutationScope,
  resolveInstructorMutationPermission,
  scopeWorkspaceForInstructor,
  type InstructorScope,
} from "@/lib/instructor/store.server";
import {
  resolveStudentScope,
  scopeWorkspaceForStudent,
} from "@/lib/student/store.server";
import {
  authorizeAndResolvePlaybackUrl,
  clearVideoMetaCacheForTests,
  deleteVideoMetadataByLesson,
  upsertVideoMetadata,
} from "@/lib/course-videos/store.server";
import { createMockSupabaseClient } from "@/integrations/supabase/mock";

const WORKSPACE_FILE = path.resolve(process.cwd(), ".data/owner-workspace.json");
let originalWorkspaceFileContent: string | null = null;

beforeAll(() => {
  if (fs.existsSync(WORKSPACE_FILE)) {
    originalWorkspaceFileContent = fs.readFileSync(WORKSPACE_FILE, "utf8");
  }
});

afterAll(() => {
  if (originalWorkspaceFileContent !== null) {
    fs.writeFileSync(WORKSPACE_FILE, originalWorkspaceFileContent, "utf8");
  } else if (fs.existsSync(WORKSPACE_FILE)) {
    fs.unlinkSync(WORKSPACE_FILE);
  }
});

describe("Course Pricing Helpers (Free & Custom Paid ETB)", () => {
  it("resolves Free courses to ETB 0 and Paid courses to custom positive ETB prices", () => {
    expect(isCourseFree(0)).toBe(true);
    expect(isCourseFree(500, "free")).toBe(true);
    expect(isCourseFree(0, "paid")).toBe(false);
    expect(isCourseFree(undefined, undefined)).toBe(false);

    expect(resolveCoursePriceEtb(999, "free")).toBe(0);
    expect(resolveCoursePriceEtb(0, "paid")).toBe(PRO_PRICE_ETB);
    expect(resolveCoursePriceEtb(850, "paid")).toBe(850);
    expect(resolveCoursePriceEtb(undefined, undefined)).toBe(PRO_PRICE_ETB);

    expect(PRO_PRICE_ETB).toBe(1000);
    expect(formatCoursePrice(0, "free")).toBe("Free");
    expect(formatCoursePrice(750, "paid")).toBe("ETB 750");
    expect(formatCoursePrice(undefined, undefined)).toBe(formatETB(PRO_PRICE_ETB));
    expect(formatCoursePrice(undefined, undefined)).toBe("ETB 1,000");
  });

  it("unlocks Free courses immediately for signed-in students without payment approval", async () => {
    const sb = createMockSupabaseClient();
    const unlockedFree = await checkCourseUnlockedForUser(sb, {
      courseId: "free-course-id",
      userId: "student-123",
      roles: ["student"],
      isFreeCourse: true,
    });
    expect(unlockedFree).toBe(true);

    const lockedVisitor = await checkCourseUnlockedForUser(sb, {
      courseId: "free-course-id",
      userId: undefined,
      isFreeCourse: true,
    });
    expect(lockedVisitor).toBe(false);
  });
});

describe("Course Ordering Helpers", () => {
  it("sorts courses using persisted courseOrder while keeping unlisted courses in relative order", () => {
    const courses = [
      { id: "c1", title: "Alpha" },
      { id: "c2", title: "Beta" },
      { id: "c3", title: "Gamma" },
      { id: "c4", title: "Delta" },
    ];

    const sorted = sortCoursesByOrder(courses, ["c3", "c1", "c3"]);
    expect(sorted.map((c) => c.id)).toEqual(["c3", "c1", "c2", "c4"]);
    expect(sortCoursesByOrder(courses, []).map((c) => c.id)).toEqual(["c1", "c2", "c3", "c4"]);
  });

  it("merges an instructor's reordered subset without scrambling other instructors' slots", () => {
    const currentOrder = ["other-a", "mine-1", "other-b", "mine-2", "mine-3"];
    const merged = mergeSubsetCourseOrder(currentOrder, ["mine-3", "mine-1", "mine-2"]);
    expect(merged).toEqual(["other-a", "mine-3", "other-b", "mine-1", "mine-2"]);
  });
});

describe("Server Store Pricing & Drag-and-Drop Order Persistence", () => {
  it("maps reorder_courses to courses/edit permission and normalizes Free vs Paid meta", () => {
    expect(
      resolvePermissionForMutation({ type: "reorder_courses", orderedCourseIds: ["c1", "c2"] }),
    ).toEqual({ module: "courses", action: "edit" });
    expect(
      resolveInstructorMutationPermission({
        type: "reorder_courses",
        orderedCourseIds: ["c1", "c2"],
      }),
    ).toEqual({ module: "courses", action: "edit" });

    const { state: freeState } = applyWorkspaceMutation(
      {
        type: "upsert_course_meta",
        payload: {
          courseId: "test-free-course",
          pricingType: "free",
          priceEtb: 450,
          enrollmentMode: "open",
          maxCapacity: 50,
          classSectionId: null,
          academicTermId: null,
        },
      },
      "owner-1",
      ["owner"],
    );
    expect(freeState.courseMeta["test-free-course"]?.pricingType).toBe("free");
    expect(freeState.courseMeta["test-free-course"]?.priceEtb).toBe(0);

    const { state: paidState } = applyWorkspaceMutation(
      {
        type: "upsert_course_meta",
        payload: {
          courseId: "test-custom-paid-course",
          pricingType: "paid",
          priceEtb: 1450,
          enrollmentMode: "open",
          maxCapacity: 30,
          classSectionId: null,
          academicTermId: null,
        },
      },
      "instructor-1",
      ["instructor"],
    );
    expect(paidState.courseMeta["test-custom-paid-course"]?.pricingType).toBe("paid");
    expect(paidState.courseMeta["test-custom-paid-course"]?.priceEtb).toBe(1450);
  });

  it("persists global order for Owner/Admin and scoped subset merge for Instructor", () => {
    const { state: ownerOrdered } = applyWorkspaceMutation(
      {
        type: "reorder_courses",
        orderedCourseIds: ["other-1", "inst-a", "other-2", "inst-b"],
      },
      "owner-1",
      ["owner"],
    );
    expect(ownerOrdered.courseOrder).toEqual(["other-1", "inst-a", "other-2", "inst-b"]);

    const { state: instructorOrdered } = applyWorkspaceMutation(
      {
        type: "reorder_courses",
        orderedCourseIds: ["inst-b", "inst-a"],
      },
      "inst-user-1",
      ["instructor"],
    );
    expect(instructorOrdered.courseOrder).toEqual(["other-1", "inst-b", "other-2", "inst-a"]);
  });

  it("enforces instructor ownership on reorder_courses and exposes courseOrder in scoped workspace", () => {
    const state = structuredClone(getOwnerWorkspaceState());
    state.courseOrder = ["course-other", "course-mine"];

    const scope: InstructorScope = {
      instructorId: "inst-1",
      assignedCourseIds: new Set(["course-mine"]),
      assignedClassIds: new Set(),
      assignedStudentIds: new Set(),
      linkedParentIds: new Set(),
    };

    const scoped = scopeWorkspaceForInstructor(state, scope);
    expect(scoped.courseOrder).toEqual(["course-other", "course-mine"]);

    expect(() =>
      assertInstructorMutationScope(
        { type: "reorder_courses", orderedCourseIds: ["course-mine"] },
        scope,
        state,
        false,
      ),
    ).not.toThrow();

    expect(() =>
      assertInstructorMutationScope(
        { type: "reorder_courses", orderedCourseIds: ["course-mine", "course-other"] },
        scope,
        state,
        false,
      ),
    ).toThrow(/Forbidden/i);
  });

  it("automatically grants students paidCourseIds & video playback access for Free courses", async () => {
    clearVideoMetaCacheForTests();
    const mockSb = createMockSupabaseClient();
    const publishedCoursesResult = await mockSb
      .from("courses")
      .select("id,title,instructor_id,status")
      .eq("status", "published");
    const publishedCourses = publishedCoursesResult.data ?? [];
    expect(publishedCourses.length).toBeGreaterThanOrEqual(1);

    const freeCourse = publishedCourses[0]!;
    const secondCourseId = "22222222-2222-4222-8222-222222222299";
    await mockSb.from("courses").insert({
      id: secondCourseId,
      title: "Paid Custom Course",
      slug: "paid-custom-course",
      short_description: "Custom paid test course",
      description: "Custom paid test course description",
      level: "Intermediate",
      duration_hours: 3,
      status: "published",
    });
    const paidCourse = { id: secondCourseId, instructor_id: null };

    applyWorkspaceMutation(
      {
        type: "upsert_course_meta",
        payload: {
          courseId: freeCourse.id,
          pricingType: "free",
          priceEtb: 0,
          enrollmentMode: "open",
          maxCapacity: 100,
          classSectionId: null,
          academicTermId: null,
        },
      },
      "owner-1",
      ["owner"],
    );
    applyWorkspaceMutation(
      {
        type: "upsert_course_meta",
        payload: {
          courseId: paidCourse.id,
          pricingType: "paid",
          priceEtb: 650,
          enrollmentMode: "open",
          maxCapacity: 100,
          classSectionId: null,
          academicTermId: null,
        },
      },
      "owner-1",
      ["owner"],
    );
    applyWorkspaceMutation(
      {
        type: "reorder_courses",
        orderedCourseIds: [paidCourse.id, freeCourse.id],
      },
      "owner-1",
      ["owner"],
    );

    const ws = getOwnerWorkspaceState();
    const scope = await resolveStudentScope(
      mockSb as never,
      "student-free-access-test",
      ws,
      true,
      ["student"],
    );

    expect(scope.paidCourseIds.has(freeCourse.id)).toBe(true);
    expect(scope.paidCourseIds.has(paidCourse.id)).toBe(false);

    const scopedStudent = scopeWorkspaceForStudent(ws, scope);
    expect(scopedStudent.courseOrder).toEqual([paidCourse.id, freeCourse.id]);
    expect(scopedStudent.courseMeta[freeCourse.id]?.pricingType).toBe("free");
    expect(scopedStudent.courseMeta[freeCourse.id]?.priceEtb).toBe(0);

    // Playback check: Lesson #2+ of the free course plays for an unpaid student
    const freeLessonId = "free-course-lesson-2-test";
    upsertVideoMetadata({
      id: freeLessonId,
      lessonId: freeLessonId,
      lessonTitle: "Free lesson 2",
      moduleTitle: "Free course",
      originalFilename: "",
      courseId: freeCourse.id,
      courseInstructorId: freeCourse.instructor_id ?? null,
      courseStatus: "published",
      storagePath: "",
      mimeType: "video/mp4",
      fileSize: 0,
      durationSeconds: 180,
      uploadedBy: "owner-1",
      uploadedAt: new Date().toISOString(),
      published: true,
      isFreePreview: false,
      position: 2,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const mockSupabaseWithLesson = {
      from: (table: string) => {
        if (table === "lesson_media") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
                  error: null,
                }),
              }),
            }),
          };
        }
        return mockSb.from(table as never);
      },
    };

    try {
      const req = new Request("http://localhost:3000/api/course-videos/play", {
        headers: {
          Authorization: `Bearer mock.${Buffer.from("student-free-access-test", "utf8").toString("base64")}.tok`,
        },
      });
      const playback = await authorizeAndResolvePlaybackUrl(req, {
        lessonId: freeLessonId,
        courseId: freeCourse.id,
        supabaseOverride: mockSupabaseWithLesson as never,
      });
      expect(playback.ok).toBe(true);
    } finally {
      deleteVideoMetadataByLesson(freeLessonId);
      await mockSb.from("courses").delete().eq("id", secondCourseId);
    }
  });
});
