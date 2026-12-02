import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { generateJsonWithAiAuto } from "@/lib/ai-gateway.server";
import {
  authenticateVideoRequest,
  listVideoMetadataForCourse,
} from "@/lib/course-videos/store.server";
import { applyWorkspaceMutation, getOwnerWorkspaceState } from "@/lib/owner/store.server";
import type { ExamAssessment, ExamQuestion, ExamQuestionType } from "@/lib/owner/types";

const requestSchema = z.object({
  courseId: z.string().min(1).max(64),
  examType: z
    .enum(["quiz", "midterm", "final", "practical", "assignment"])
    .optional()
    .default("quiz"),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]).optional().default("intermediate"),
  questionTypes: z
    .array(
      z.enum(["multiple_choice", "true_false", "matching", "short_answer", "essay", "practical"]),
    )
    .optional(),
  questionCount: z.number().int().min(2).max(25).optional().default(6),
  title: z.string().trim().max(200).optional(),
  focusTopic: z.string().trim().max(300).optional(),
  saveToWorkspace: z.boolean().optional().default(false),
  approveAndPublish: z.boolean().optional().default(false),
});

export const Route = createFileRoute("/api/ai/generate-exam")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = await authenticateVideoRequest(request);
        if (!auth.ok) return auth.response;

        const isAuthorizedStaff = auth.auth.roles.some((r) =>
          ["owner", "admin", "instructor"].includes(r),
        );
        if (!isAuthorizedStaff) {
          return Response.json(
            { error: "Forbidden: Only instructors, admins, or owners may generate examinations." },
            { status: 403 },
          );
        }

        const raw = await request.json().catch(() => null);
        const parsed = requestSchema.safeParse(raw);
        if (!parsed.success) {
          return Response.json(
            { error: "Invalid exam generation payload.", details: parsed.error.issues },
            { status: 400 },
          );
        }

        const {
          courseId,
          examType,
          difficulty,
          questionTypes = ["multiple_choice", "true_false", "short_answer", "practical"],
          questionCount,
          title: customTitle,
          focusTopic,
          saveToWorkspace,
          approveAndPublish,
        } = parsed.data;

        // Fetch course info & curriculum from database
        const { data: course } = await auth.auth.supabase
          .from("courses")
          .select("title,description,short_description,objectives")
          .eq("id", courseId)
          .maybeSingle();

        const { data: lessons } = await auth.auth.supabase
          .from("lessons")
          .select("title,description,position,duration_minutes")
          .eq("course_id", courseId)
          .order("position");

        const courseTitle = course?.title ?? "Course Assessment";
        const courseDescription = course?.description ?? course?.short_description ?? "";
        const courseObjectives = Array.isArray(course?.objectives)
          ? course.objectives.join("; ")
          : "";
        const lessonList = (lessons ?? [])
          .map((l, i) => `${i + 1}. ${l.title}${l.description ? ` - ${l.description}` : ""}`)
          .join("\n");

        // Fetch workspace resources and uploaded video lessons for rich grounding
        const workspaceState = getOwnerWorkspaceState();
        const courseResources = (workspaceState.resources ?? [])
          .filter((r) => r.courseId === courseId)
          .map(
            (r) =>
              `- [${r.type.toUpperCase()}] ${r.title}: ${r.description || "Resource material"}`,
          )
          .join("\n");

        const courseMaterials = (workspaceState.courseMaterials ?? [])
          .filter((m) => m.courseId === courseId)
          .map(
            (m) =>
              `- [${m.type.toUpperCase()}] ${m.title} (${m.topic}): ${m.description || "Course study document"}`,
          )
          .join("\n");

        const courseVideos = listVideoMetadataForCourse(courseId)
          .map(
            (v, idx) =>
              `- Video Lecture ${idx + 1}: "${v.lessonTitle}" (Module: ${v.moduleTitle || "General"}, File: ${v.originalFilename})`,
          )
          .join("\n");

        const geminiApiKey = process.env["GEMINI_API_KEY"];
        const lovableApiKey = process.env["LOVABLE_API_KEY"];
        if (!geminiApiKey && !lovableApiKey) {
          return Response.json(
            { error: "Missing GEMINI_API_KEY or LOVABLE_API_KEY environment variable." },
            { status: 500 },
          );
        }

        const prompt = [
          `Generate a comprehensive, academically rigorous, professional ${examType.toUpperCase()} examination for the following course at Ezana Academy.`,
          `Course Title: "${courseTitle}"`,
          courseDescription ? `Course Syllabus/Overview: ${courseDescription}` : "",
          courseObjectives ? `Key Learning Objectives: ${courseObjectives}` : "",
          focusTopic ? `Special Assessment Focus/Topic: ${focusTopic}` : "",
          lessonList ? `Curriculum & Lesson Outline:\n${lessonList}` : "",
          courseVideos ? `Available Video Lectures:\n${courseVideos}` : "",
          courseResources
            ? `Course Digital Resources & Documents (PDFs, Slides, Handouts):\n${courseResources}`
            : "",
          courseMaterials ? `Supplementary Course Materials:\n${courseMaterials}` : "",
          `Assessment Specifications:`,
          `- Difficulty Level: ${difficulty}`,
          `- Assessment Type: ${examType}`,
          `- Number of Questions to generate: ${questionCount}`,
          `- Allowed Question Types to include: ${questionTypes.join(", ")}`,
          customTitle ? `- Suggested Title: ${customTitle}` : "",
          ``,
          `STRICT GROUNDING REQUIREMENT:`,
          `All questions must be derived directly from the supplied course materials, video lectures, and syllabus above. Do NOT ask generic, unrelated, or hallucinated questions outside this subject matter.`,
          ``,
          `FOR EACH QUESTION, PROVIDE:`,
          `1. 'prompt': Clear, well-formulated question or practical challenge.`,
          `2. 'questionType': One of ${JSON.stringify(questionTypes)}.`,
          `3. 'options': Array of options.`,
          `   - If 'multiple_choice': provide exactly 4 distinct choices.`,
          `   - If 'true_false': provide ["True", "False"].`,
          `   - If 'matching': provide 4 matching pairs as strings (e.g. ["Term A - Definition A", "Term B - Definition B", "Term C - Definition C", "Term D - Definition D"]).`,
          `   - If 'short_answer', 'essay', or 'practical': provide an empty array [] or specific step instructions.`,
          `4. 'correctAnswer': The unambiguous correct answer, complete model solution, or matching key.`,
          `5. 'points': Number of points (scale to a total max score between 50 and 100).`,
          `6. 'markingScheme': Explicit grading criteria and rubric guidelines on how partial and full credit are awarded.`,
          `7. 'difficulty': "${difficulty}" or specific ("beginner", "intermediate", "advanced").`,
          `8. 'gradingCriteria': Concrete evaluation criteria (e.g., technical accuracy, methodology, clarity, completeness).`,
          ``,
          `RETURN ONLY A VALID JSON OBJECT MATCHING THIS EXACT SCHEMA:`,
          `{
            "title": "string",
            "instructions": "string (clear student exam directions)",
            "difficulty": "${difficulty}",
            "durationMinutes": number (e.g. 45 to 90),
            "maxScore": number,
            "passingScore": number,
            "markingScheme": "string (overall exam grading policy and criteria)",
            "gradingCriteria": "string (holistic evaluation standards)",
            "questions": [
              {
                "id": "string (short unique id, e.g. q1, q2)",
                "prompt": "string",
                "questionType": "multiple_choice | true_false | matching | short_answer | essay | practical",
                "options": ["string"],
                "correctAnswer": "string",
                "points": number,
                "markingScheme": "string",
                "difficulty": "beginner | intermediate | advanced",
                "gradingCriteria": "string"
              }
            ]
          }`,
        ]
          .filter(Boolean)
          .join("\n\n");

        try {
          const text = await generateJsonWithAiAuto({
            prompt,
            systemInstruction:
              "You are Ezana Academy's Chief Academic Assessment Officer and Curriculum Architect. Ground all examination questions strictly and faithfully in the supplied course materials, syllabus, video lectures, and resources.",
            geminiApiKey,
            lovableApiKey,
          });
          const generated = JSON.parse(text);

          const safeQuestions: ExamQuestion[] = Array.isArray(generated.questions)
            ? generated.questions.map((q: Record<string, unknown>, idx: number) => ({
                id:
                  (typeof q["id"] === "string" && q["id"]) ||
                  `q-${idx + 1}-${crypto.randomUUID().slice(0, 8)}`,
                prompt: String(q["prompt"] || `Question ${idx + 1}`),
                questionType: (typeof q["questionType"] === "string" &&
                questionTypes.includes(q["questionType"] as ExamQuestionType)
                  ? q["questionType"]
                  : "multiple_choice") as ExamQuestionType,
                options: Array.isArray(q["options"]) ? q["options"].map(String) : [],
                correctAnswer: String(q["correctAnswer"] || ""),
                points: Math.max(1, Number(q["points"]) || 10),
                ...(q["markingScheme"] ? { markingScheme: String(q["markingScheme"]) } : {}),
                difficulty:
                  typeof q["difficulty"] === "string" &&
                  ["beginner", "intermediate", "advanced"].includes(q["difficulty"])
                    ? (q["difficulty"] as "beginner" | "intermediate" | "advanced")
                    : difficulty,
                ...(q["gradingCriteria"] ? { gradingCriteria: String(q["gradingCriteria"]) } : {}),
              }))
            : [];

          const calculatedMaxScore = safeQuestions.reduce((sum, q) => sum + q.points, 0) || 100;
          const passingScore = Math.max(
            1,
            Math.round(calculatedMaxScore * 0.6), // Standard 60% passing mark
          );

          const assessment: ExamAssessment = {
            id: crypto.randomUUID(),
            title:
              customTitle?.trim() ||
              generated.title ||
              `${courseTitle} — ${examType.toUpperCase()} Examination`,
            courseId,
            termId: workspaceState.terms.find((t) => t.isCurrent)?.id ?? null,
            examType,
            scheduledDate: new Date().toISOString().slice(0, 10),
            startTime: "09:00",
            durationMinutes: Number(generated.durationMinutes) || 60,
            maxScore: calculatedMaxScore,
            passingScore: generated.passingScore ? Number(generated.passingScore) : passingScore,
            instructions:
              generated.instructions ||
              "Read all questions carefully. Provide thorough answers demonstrating your knowledge and practical skills.",
            questions: safeQuestions,
            status: approveAndPublish ? "scheduled" : "draft",
            difficulty,
            markingScheme:
              generated.markingScheme ||
              "Standard rubric scoring based on demonstrated technical proficiency.",
            gradingCriteria:
              generated.gradingCriteria ||
              "Accuracy, methodology, completeness, and conceptual clarity.",
            isAiGenerated: true,
            approvedBy: approveAndPublish ? auth.auth.userId : null,
            approvedAt: approveAndPublish ? new Date().toISOString() : null,
            createdAt: new Date().toISOString(),
          };

          if (saveToWorkspace) {
            applyWorkspaceMutation(
              {
                type: "upsert_exam",
                payload: assessment,
              },
              auth.auth.userId,
              auth.auth.roles,
            );
          }

          return Response.json(
            {
              ok: true,
              assessment,
              grounding: {
                courseTitle,
                lessonsCount: lessons?.length ?? 0,
                videosCount: courseVideos ? courseVideos.split("\n").length : 0,
                resourcesCount:
                  (courseResources ? courseResources.split("\n").length : 0) +
                  (courseMaterials ? courseMaterials.split("\n").length : 0),
              },
            },
            { status: 200 },
          );
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "AI examination generation failed.";
          return Response.json({ error: message }, { status: 500 });
        }
      },
    },
  },
});
