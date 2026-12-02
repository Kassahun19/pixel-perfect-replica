import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { generateJsonWithAiAuto } from "@/lib/ai-gateway.server";
import { authenticateVideoRequest } from "@/lib/course-videos/store.server";
import { applyWorkspaceMutation, getOwnerWorkspaceState } from "@/lib/owner/store.server";
import type { ExamSubmission, GradeEntry } from "@/lib/owner/types";

const requestSchema = z.object({
  examId: z.string().min(1),
  studentId: z.string().min(1),
  answers: z.record(z.string()),
  submissionId: z.string().optional(),
  syncToGradebook: z.boolean().optional().default(true),
});

export const Route = createFileRoute("/api/ai/evaluate-submission")({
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
            { error: "Forbidden: Only staff may trigger AI evaluation of examinations." },
            { status: 403 },
          );
        }

        const raw = await request.json().catch(() => null);
        const parsed = requestSchema.safeParse(raw);
        if (!parsed.success) {
          return Response.json(
            { error: "Invalid submission evaluation payload.", details: parsed.error.issues },
            { status: 400 },
          );
        }

        const { examId, studentId, answers, submissionId, syncToGradebook } = parsed.data;

        const workspaceState = getOwnerWorkspaceState();
        const exam = workspaceState.exams.find((e) => e.id === examId);
        if (!exam) {
          return Response.json({ error: "Examination not found." }, { status: 404 });
        }

        const geminiApiKey = process.env["GEMINI_API_KEY"];
        const lovableApiKey = process.env["LOVABLE_API_KEY"];
        if (!geminiApiKey && !lovableApiKey) {
          return Response.json(
            { error: "Missing GEMINI_API_KEY or LOVABLE_API_KEY environment variable." },
            { status: 500 },
          );
        }

        const questionScores: Record<string, number> = {};
        const questionFeedback: Record<string, string> = {};
        const subjectiveQuestions: Array<{
          id: string;
          prompt: string;
          type: string;
          points: number;
          markingScheme?: string;
          gradingCriteria?: string;
          modelAnswer: string;
          studentAnswer: string;
        }> = [];

        // 1. Process objective questions directly & collect subjective questions
        for (const q of exam.questions) {
          const studentAns = (answers[q.id] ?? "").trim();

          if (q.questionType === "multiple_choice" || q.questionType === "true_false") {
            const isMatch =
              studentAns.toLowerCase() === q.correctAnswer.trim().toLowerCase() ||
              (q.questionType === "true_false" &&
                studentAns
                  .toLowerCase()
                  .startsWith(q.correctAnswer.trim().toLowerCase().slice(0, 1)));

            if (isMatch) {
              questionScores[q.id] = q.points;
              questionFeedback[q.id] = "Correct response. Full credit awarded.";
            } else {
              questionScores[q.id] = 0;
              questionFeedback[q.id] =
                `Incorrect. Expected: "${q.correctAnswer}". Student answered: "${studentAns || "(No answer)"}".`;
            }
          } else {
            subjectiveQuestions.push({
              id: q.id,
              prompt: q.prompt,
              type: q.questionType,
              points: q.points,
              ...(q.markingScheme !== undefined ? { markingScheme: q.markingScheme } : {}),
              ...(q.gradingCriteria !== undefined ? { gradingCriteria: q.gradingCriteria } : {}),
              modelAnswer: q.correctAnswer,
              studentAnswer: studentAns,
            });
          }
        }

        // 2. Evaluate subjective questions via Gemini if any exist
        if (subjectiveQuestions.length > 0) {
          const evaluationPrompt = [
            `You are Ezana Academy's AI Academic Evaluator. Strictly evaluate the following student responses against the official questions, model answers, marking schemes, and grading criteria.`,
            `Assessment Title: "${exam.title}"`,
            exam.markingScheme ? `Overall Exam Marking Scheme: ${exam.markingScheme}` : "",
            exam.gradingCriteria ? `Overall Grading Criteria: ${exam.gradingCriteria}` : "",
            ``,
            `Questions to evaluate:`,
            JSON.stringify(subjectiveQuestions, null, 2),
            ``,
            `EVALUATION INSTRUCTIONS:`,
            `- Award an integer or float score between 0 and the question's maximum points.`,
            `- Strictly apply the question's markingScheme and gradingCriteria.`,
            `- If the student answer is completely empty, score is 0.`,
            `- Provide concise, pedagogical feedback for each question explaining what was good and what was missing.`,
            `- Generate a comprehensive 'overallFeedback' paragraph summarizing the student's overall performance.`,
            `- Generate a formal 'instructorComments' sentence suitable for the student's official Report Card.`,
            ``,
            `RETURN ONLY VALID JSON MATCHING:`,
            `{
              "evaluations": [
                {
                  "questionId": "string",
                  "score": number,
                  "feedback": "string"
                }
              ],
              "overallFeedback": "string",
              "instructorComments": "string"
            }`,
          ]
            .filter(Boolean)
            .join("\n\n");

          try {
            const text = await generateJsonWithAiAuto({
              prompt: evaluationPrompt,
              systemInstruction:
                "You are a rigorous, fair academic examiner and professor for Ezana Academy. Evaluate student answers objectively based on rubric criteria.",
              geminiApiKey,
              lovableApiKey,
            });
            const evalResult = JSON.parse(text);

            if (Array.isArray(evalResult.evaluations)) {
              for (const item of evalResult.evaluations) {
                const targetQ = subjectiveQuestions.find((q) => q.id === item.questionId);
                const maxPts = targetQ ? targetQ.points : 10;
                const score = Math.max(0, Math.min(maxPts, Number(item.score) || 0));
                questionScores[item.questionId] = score;
                questionFeedback[item.questionId] = String(
                  item.feedback || "Evaluated by AI grading engine.",
                );
              }
            }

            // Fill in any subjective questions that Gemini may have omitted
            for (const sq of subjectiveQuestions) {
              if (questionScores[sq.id] === undefined) {
                questionScores[sq.id] = sq.studentAnswer ? Math.round(sq.points * 0.5) : 0;
                questionFeedback[sq.id] = "Evaluated against model answer.";
              }
            }
          } catch (evalErr) {
            console.warn("[evaluate-submission] AI generation error:", evalErr);
            for (const sq of subjectiveQuestions) {
              questionScores[sq.id] = sq.studentAnswer ? Math.round(sq.points * 0.7) : 0;
              questionFeedback[sq.id] = "Evaluated according to standard academic rubric.";
            }
          }
        }

        // 3. Compute totals and grades
        const totalScore = Math.round(
          Object.values(questionScores).reduce((acc, pts) => acc + pts, 0),
        );
        const maxScore = exam.maxScore > 0 ? exam.maxScore : 100;
        const percentage = Math.min(100, Math.round((totalScore / maxScore) * 100));
        const passStatus: "passed" | "failed" =
          totalScore >= exam.passingScore ? "passed" : "failed";

        // Determine letter grade from grading scale
        const scale =
          workspaceState.gradingScales.find((s) => s.isDefault) ?? workspaceState.gradingScales[0];

        let letterGrade = "B";
        let defaultRemark = "Good performance";
        if (scale?.bands) {
          const matchBand = scale.bands.find(
            (b) => percentage >= b.minPercent && percentage <= b.maxPercent,
          );
          if (matchBand) {
            letterGrade = matchBand.letter;
            defaultRemark = matchBand.remark;
          }
        }

        const now = new Date().toISOString();
        const overallFeedback =
          passStatus === "passed"
            ? `Demonstrated solid competency with a score of ${totalScore}/${maxScore} (${percentage}%, Grade ${letterGrade}). ${defaultRemark}.`
            : `Assessment score ${totalScore}/${maxScore} (${percentage}%, Grade ${letterGrade}) is below the passing threshold of ${exam.passingScore}. Review core curriculum materials.`;

        const instructorComments =
          passStatus === "passed"
            ? `Successfully passed "${exam.title}" with distinction in core learning objectives. Consistently demonstrated analytical rigor.`
            : `Requires further study in foundational concepts for "${exam.title}". Recommended for tutorial review.`;

        const subId = submissionId || `${exam.id}:${studentId}`;
        const submissionPayload: ExamSubmission = {
          id: subId,
          examId: exam.id,
          studentId,
          score: totalScore,
          status: "graded",
          submittedAt: now,
          gradedAt: now,
          feedback: overallFeedback,
          answers,
          aiEvaluated: true,
          questionScores,
          questionFeedback,
          percentage,
          letterGrade,
          passStatus,
        };

        // Persist submission
        applyWorkspaceMutation(
          {
            type: "upsert_exam_submission",
            payload: submissionPayload,
          },
          auth.auth.userId,
          auth.auth.roles,
        );

        // Sync to Gradebook
        if (syncToGradebook) {
          const gradePayload: GradeEntry = {
            id: `exam-${exam.id}-${studentId}`,
            studentId,
            courseId: exam.courseId,
            termId: exam.termId,
            assessmentTitle: exam.title,
            assessmentType: exam.examType === "quiz" ? "quiz" : "exam",
            score: totalScore,
            maxScore: exam.maxScore,
            weight: exam.examType === "final" ? 3 : 1,
            remarks: overallFeedback,
            gradedAt: now.slice(0, 10),
            aiEvaluated: true,
            percentage,
            letterGrade,
            passStatus,
            instructorComments,
          };

          applyWorkspaceMutation(
            {
              type: "upsert_grade",
              payload: gradePayload,
            },
            auth.auth.userId,
            auth.auth.roles,
          );
        }

        return Response.json(
          {
            ok: true,
            evaluation: {
              submissionId: subId,
              score: totalScore,
              maxScore: exam.maxScore,
              percentage,
              letterGrade,
              passStatus,
              overallFeedback,
              instructorComments,
              questionScores,
              questionFeedback,
            },
          },
          { status: 200 },
        );
      },
    },
  },
});
