import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMockSupabaseClient } from "@/integrations/supabase/mock";
import {
  contentTypeForFilename,
  detectResourceType,
  sanitizeResourceFilename,
} from "@/lib/resource-utils";
import {
  readResourceFile,
  resolveSafeLocalResourcePath,
  saveResourceFile,
} from "@/lib/resources/store.server";
import {
  checkCourseUnlockedForUser,
  ensureEnrollmentForApprovedPayment,
} from "@/lib/payments/unlock";

const createdLocalFiles: string[] = [];

describe("E-learning resource upload & sanitization", () => {
  afterEach(() => {
    for (const storagePath of createdLocalFiles.splice(0)) {
      try {
        const localPath = resolveSafeLocalResourcePath(storagePath);
        if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
        const dir = path.dirname(localPath);
        if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
          fs.rmdirSync(dir);
        }
      } catch {
        // Ignore test cleanup errors
      }
    }
  });

  it("sanitizes ASCII, Amharic, and path-like filenames safely while preserving extensions", () => {
    expect(sanitizeResourceFilename("AI ለጀማሪዎች መማሪያ መጽሐፍ.pdf")).toBe("AI.pdf");
    expect(sanitizeResourceFilename("መማሪያ መጽሐፍ.pdf")).toBe("resource.pdf");
    expect(sanitizeResourceFilename("Quarter 1 Results & Notes.xlsx")).toBe(
      "Quarter_1_Results_Notes.xlsx",
    );
    expect(sanitizeResourceFilename("Course Slides (v2).pptx")).toBe("Course_Slides_v2.pptx");
    expect(sanitizeResourceFilename("Assignments Archive.zip")).toBe("Assignments_Archive.zip");
    expect(sanitizeResourceFilename("../../secret/report.docx")).toBe("report.docx");
  });

  it("detects resource types and content types across PDF, Word, Excel, PPT, CSV, ZIP, images, and links", () => {
    expect(detectResourceType("guide.pdf")).toBe("pdf");
    expect(detectResourceType("slides.pptx")).toBe("presentation");
    expect(detectResourceType("workbook.xlsx")).toBe("document");
    expect(detectResourceType("roster.csv")).toBe("document");
    expect(detectResourceType("bundle.zip")).toBe("document");
    expect(detectResourceType("lesson.mp4")).toBe("video");
    expect(detectResourceType("https://example.org/reference")).toBe("link");

    expect(contentTypeForFilename("doc.pdf")).toBe("application/pdf");
    expect(contentTypeForFilename("doc.docx")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(contentTypeForFilename("sheet.xlsx")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(contentTypeForFilename("deck.pptx")).toBe(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    );
    expect(contentTypeForFilename("data.csv")).toBe("text/csv; charset=utf-8");
    expect(contentTypeForFilename("pack.zip")).toBe("application/zip");
  });

  it("blocks path traversal and round-trips PDF and Office resource files through local store", async () => {
    expect(() => resolveSafeLocalResourcePath("../outside.pdf")).toThrow();
    expect(() => resolveSafeLocalResourcePath("short/file.pdf")).toThrow();
    expect(() => resolveSafeLocalResourcePath("user_12345678/../../etc/passwd")).toThrow();

    const pdfBytes = Buffer.from("%PDF-1.4 sample document bytes", "utf8");
    const saved = await saveResourceFile({
      userId: "testuser_12345678",
      filename: "AI ለጀማሪዎች መማሪያ መጽሐፍ.pdf",
      contentType: "application/pdf",
      bytes: pdfBytes,
    });
    createdLocalFiles.push(saved.storagePath);

    expect(saved.url).toBe(`/api/resources/${saved.storagePath}`);
    expect(saved.filename).toBe("AI.pdf");

    const loaded = await readResourceFile(saved.storagePath);
    expect(loaded).not.toBeNull();
    expect(loaded?.contentType).toBe("application/pdf");
    expect(Buffer.isBuffer(loaded?.body) ? loaded.body.toString("utf8") : "").toContain("%PDF-1.4");

    const xlsxBytes = Buffer.from("PK\x03\x04mock-xlsx", "utf8");
    const savedXlsx = await saveResourceFile({
      userId: "testuser_12345678",
      filename: "Student Grades.xlsx",
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      bytes: xlsxBytes,
    });
    createdLocalFiles.push(savedXlsx.storagePath);
    const loadedXlsx = await readResourceFile(savedXlsx.storagePath);
    expect(loadedXlsx?.contentType).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });
});

describe("Immediate course video unlock upon payment approval", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("immediately unlocks all course videos and auto-enrolls the student when payment is approved", async () => {
    const sb = createMockSupabaseClient();
    const courseId = "22222222-2222-4222-8222-222222222201";

    // Create owner first so student gets student role
    await sb.auth.signUp({
      email: "owner@ezanaacademy.et",
      password: "Password123",
      options: { data: { first_name: "Ezana", last_name: "Owner" } },
    });
    await sb.auth.signUp({
      email: "abebe@ezanaacademy.et",
      password: "Password123",
      options: { data: { first_name: "Abebe", last_name: "Bekele" } },
    });

    const { data: authData } = await sb.auth.getUser();
    const studentId = authData.user!.id;

    expect(
      await checkCourseUnlockedForUser(sb, { courseId, userId: studentId, isStaff: false }),
    ).toBe(false);

    const { data: lessons } = await sb
      .from("lessons")
      .select("id,position")
      .eq("course_id", courseId)
      .order("position", { ascending: true });
    expect((lessons ?? []).length).toBeGreaterThanOrEqual(8);

    // Before payment approval: lesson 6 and lesson 8 media are locked
    const proLessons = lessons!.slice(5);
    for (const lesson of proLessons) {
      const { data: lockedMedia } = await sb
        .from("lesson_media")
        .select("video_url")
        .eq("lesson_id", lesson.id)
        .maybeSingle();
      expect(lockedMedia).toBeNull();
    }

    // Student submits pending payment
    const { data: payment, error: insertErr } = await sb
      .from("payments")
      .insert({
        user_id: studentId,
        course_id: courseId,
        amount: 1000,
        method: "Telebirr",
        reference: "TXN-UNLOCK-001",
      })
      .select("*")
      .single();
    expect(insertErr).toBeNull();
    expect(payment?.status).toBe("pending");

    // Staff approves payment + ensures enrollment
    const { error: approveErr } = await sb
      .from("payments")
      .update({ status: "approved", review_note: "Verified & approved" })
      .eq("id", payment!.id);
    expect(approveErr).toBeNull();
    await ensureEnrollmentForApprovedPayment(sb, studentId, courseId);

    // Immediately unlocked + enrolled + all pro lessons return video URLs
    expect(
      await checkCourseUnlockedForUser(sb, { courseId, userId: studentId, isStaff: false }),
    ).toBe(true);

    const { data: enrollments } = await sb
      .from("enrollments")
      .select("*")
      .eq("user_id", studentId)
      .eq("course_id", courseId);
    expect(enrollments?.length).toBe(1);

    for (const lesson of proLessons) {
      const { data: unlockedMedia } = await sb
        .from("lesson_media")
        .select("video_url")
        .eq("lesson_id", lesson.id)
        .maybeSingle();
      expect(unlockedMedia?.video_url).toBeTruthy();
    }
  });
});
