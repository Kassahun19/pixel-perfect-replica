import { beforeEach, describe, expect, it } from "vitest";
import { createMockSupabaseClient } from "@/integrations/supabase/mock";
import { checkCourseUnlockedForUser } from "@/lib/payments/unlock";

describe("mock owner & payment receipt workflows", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("assigns the owner role to the first user and lets them approve, reject, and delete receipts", async () => {
    const sb = createMockSupabaseClient();

    const ownerSignup = await sb.auth.signUp({
      email: "owner@ezanaacademy.et",
      password: "Password123",
      options: { data: { first_name: "Ezana", last_name: "Owner" } },
    });
    expect(ownerSignup.error).toBeNull();
    const ownerId = ownerSignup.data.user!.id;

    const { data: ownerRoles } = await sb.from("user_roles").select("role").eq("user_id", ownerId);
    expect(ownerRoles?.map((r) => r.role)).toContain("owner");

    const { data: initialPayments, error: listError } = await sb.from("payments").select("*");
    expect(listError).toBeNull();
    const pending = (initialPayments ?? []).filter((p) => p.status === "pending");
    expect(pending.length).toBeGreaterThanOrEqual(2);

    const target = pending[0]!;
    const { error: approveError } = await sb
      .from("payments")
      .update({
        status: "approved",
        review_note: "Verified Telebirr reference",
        reviewed_by: ownerId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", target.id);
    expect(approveError).toBeNull();

    const { data: afterApprove } = await sb.from("payments").select("*").eq("id", target.id).single();
    expect(afterApprove?.status).toBe("approved");
    expect(afterApprove?.review_note).toBe("Verified Telebirr reference");

    const { error: rejectError } = await sb
      .from("payments")
      .update({
        status: "rejected",
        review_note: "Reference mismatch",
      })
      .eq("id", target.id);
    expect(rejectError).toBeNull();

    const { data: afterReject } = await sb.from("payments").select("*").eq("id", target.id).single();
    expect(afterReject?.status).toBe("rejected");

    const { error: deleteError } = await sb.from("payments").delete().eq("id", target.id);
    expect(deleteError).toBeNull();

    const { data: afterDelete } = await sb.from("payments").select("*").eq("id", target.id).maybeSingle();
    expect(afterDelete).toBeNull();
  });

  it("serves local videos for free lessons and unlocks pro lessons upon payment approval", async () => {
    const sb = createMockSupabaseClient();
    await sb.auth.signUp({
      email: "student@ezanaacademy.et",
      password: "Password123",
      options: { data: { first_name: "Hanna", last_name: "Tesfaye" } },
    });
    const { data: authData } = await sb.auth.getUser();
    const userId = authData.user!.id;

    const { data: lessons } = await sb
      .from("lessons")
      .select("id,course_id,position")
      .eq("course_id", "22222222-2222-4222-8222-222222222201")
      .order("position", { ascending: true });
    expect(lessons?.length).toBeGreaterThanOrEqual(6);

    const freeLesson = lessons![0]!;
    const secondLesson = lessons![1]!;
    const proLesson = lessons![5]!;

    const { data: freeMedia } = await sb.from("lesson_media").select("video_url").eq("lesson_id", freeLesson.id).maybeSingle();
    expect(freeMedia?.video_url).toBe("/videos/lesson-1.mp4");

    const { data: secondLockedMedia } = await sb.from("lesson_media").select("video_url").eq("lesson_id", secondLesson.id).maybeSingle();
    expect(secondLockedMedia).toBeNull();

    const { data: lockedMedia } = await sb.from("lesson_media").select("video_url").eq("lesson_id", proLesson.id).maybeSingle();
    expect(lockedMedia).toBeNull();

    const { data: inserted } = await sb
      .from("payments")
      .insert({
        user_id: userId,
        course_id: "22222222-2222-4222-8222-222222222201",
        amount: 1000,
        method: "Telebirr",
        reference: "FT999888777",
      })
      .select("*")
      .single();
    expect(inserted?.status).toBe("pending");

    await sb.from("payments").update({ status: "approved" }).eq("id", inserted!.id);

    const { data: unlockedMedia } = await sb.from("lesson_media").select("video_url").eq("lesson_id", proLesson.id).maybeSingle();
    expect(unlockedMedia?.video_url).toBe("/videos/lesson-pro.mp4");
  });

  it("orders created courses chronologically ascending (first created first, later after)", async () => {
    const sb = createMockSupabaseClient();
    await sb.auth.signUp({
      email: "owner@ezanaacademy.et",
      password: "Password123",
      options: { data: { first_name: "Ezana", last_name: "Owner" } },
    });

    const { data: createdCourseA, error: errA } = await sb
      .from("courses")
      .insert({
        title: "Course Created First After Seed",
        slug: "course-created-first-after-seed",
        short_description: "First",
        description: "First course",
        level: "Beginner",
        duration_hours: 2,
        status: "published",
        created_at: "2026-12-01T10:00:00.000Z",
      })
      .select("id")
      .single();
    expect(errA).toBeNull();

    const { data: createdCourseB, error: errB } = await sb
      .from("courses")
      .insert({
        title: "Course Created Second After Seed",
        slug: "course-created-second-after-seed",
        short_description: "Second",
        description: "Second course",
        level: "Beginner",
        duration_hours: 3,
        status: "published",
        created_at: "2026-12-01T10:05:00.000Z",
      })
      .select("id")
      .single();
    expect(errB).toBeNull();

    const { data: orderedCourses } = await sb
      .from("courses")
      .select("id,title,created_at")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });

    const ids = (orderedCourses ?? []).map((c) => c.id);
    const idxA = ids.indexOf(createdCourseA!.id);
    const idxB = ids.indexOf(createdCourseB!.id);
    expect(idxA).toBeGreaterThan(-1);
    expect(idxB).toBe(idxA + 1);
  });

  it("grants Owner, Admin, and Instructor unrestricted access to Pro lessons without payment", async () => {
    const sb = createMockSupabaseClient();
    const courseId = "22222222-2222-4222-8222-222222222201";

    const { data: lessons } = await sb
      .from("lessons")
      .select("id,course_id,position")
      .eq("course_id", courseId)
      .order("position", { ascending: true });
    const proLesson = lessons![5]!;

    for (const role of ["owner", "admin", "instructor"] as const) {
      window.localStorage.clear();
      const client = createMockSupabaseClient();
      await client.auth.signUp({
        email: `${role}@ezanaacademy.et`,
        password: "Password123",
        options: { data: { first_name: "Test", last_name: role } },
      });
      const { data: authData } = await client.auth.getUser();
      const userId = authData.user!.id;

      // Replace role explicitly so each role is tested independently (and instructor is not the course owner)
      await client.from("user_roles").delete().eq("user_id", userId);
      await client.from("user_roles").insert({ user_id: userId, role });

      const unlocked = await checkCourseUnlockedForUser(client, {
        courseId,
        userId,
        isStaff: false,
        instructorId: "different-instructor-id",
      });
      expect(unlocked).toBe(true);

      const { data: proMedia } = await client
        .from("lesson_media")
        .select("video_url")
        .eq("lesson_id", proLesson.id)
        .maybeSingle();
      expect(proMedia?.video_url).toBe("/videos/lesson-pro.mp4");
    }
  });

  it("hydrates lesson durations for courses stored with duration_hours = 0", async () => {
    const sb = createMockSupabaseClient();
    await sb.auth.signUp({
      email: "owner@ezanaacademy.et",
      password: "Password123",
      options: { data: { first_name: "Ezana", last_name: "Owner" } },
    });

    const { data: htmlCourse, error: cErr } = await sb
      .from("courses")
      .insert({
        title: "HTML Full Course",
        slug: "html-full-course-test",
        short_description: "Master HTML",
        description: "Master HTML from beginner to advanced",
        level: "Beginner",
        duration_hours: 0,
        status: "published",
      })
      .select("id")
      .single();
    expect(cErr).toBeNull();

    await sb.from("lessons").insert([
      { course_id: htmlCourse!.id, title: "Intro", position: 1, duration_minutes: 14 },
      { course_id: htmlCourse!.id, title: "Tags", position: 2, duration_minutes: 21 },
    ]);

    const { data: hydrated, error: qErr } = await sb
      .from("courses")
      .select("id,duration_hours,lessons(id,duration_minutes)")
      .eq("id", htmlCourse!.id)
      .single();
    expect(qErr).toBeNull();
    const lessons = hydrated?.lessons as unknown as Array<{ id: string; duration_minutes: number }>;
    expect(lessons).toHaveLength(2);
    const totalMinutes = lessons.reduce((sum, l) => sum + l.duration_minutes, 0);
    expect(totalMinutes).toBe(35);
  });
});
