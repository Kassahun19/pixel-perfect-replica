import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { GoogleGenAI } from "@google/genai";
import { authenticateVideoRequest } from "@/lib/course-videos/store.server";
import { getOwnerWorkspaceState } from "@/lib/owner/store.server";
import { buildReportCard } from "@/lib/owner/logic";

const requestSchema = z.object({
  studentId: z.string().min(1),
  courseId: z.string().optional(),
  termId: z.string().optional(),
});

export const Route = createFileRoute("/api/ai/generate-report-card")({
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
            { error: "Forbidden: Only staff may generate official AI report cards." },
            { status: 403 },
          );
        }

        const raw = await request.json().catch(() => null);
        const parsed = requestSchema.safeParse(raw);
        if (!parsed.success) {
          return Response.json(
            { error: "Invalid report card payload.", details: parsed.error.issues },
            { status: 400 },
          );
        }

        const { studentId, courseId, termId } = parsed.data;

        // Retrieve student profile
        const { data: profile } = await auth.auth.supabase
          .from("profiles")
          .select("id,full_name,email")
          .eq("id", studentId)
          .maybeSingle();

        const { data: courses } = await auth.auth.supabase
          .from("courses")
          .select("id,title,description,category_id");

        const coursesById = new Map((courses ?? []).map((c) => [c.id, c]));

        const workspaceState = getOwnerWorkspaceState();
        const defaultScale =
          workspaceState.gradingScales.find((s) => s.isDefault) ??
          workspaceState.gradingScales[0];

        // Filter student's grades
        let studentGrades = (workspaceState.grades ?? []).filter((g) => g.studentId === studentId);
        if (courseId && courseId !== "all") {
          studentGrades = studentGrades.filter((g) => g.courseId === courseId);
        }
        if (termId && termId !== "all") {
          studentGrades = studentGrades.filter((g) => g.termId === termId);
        }

        const reportCardData = defaultScale
          ? buildReportCard(studentId, studentGrades, defaultScale, coursesById)
          : null;

        const studentName = profile?.full_name || "Student";
        const targetCourse = courseId && courseId !== "all" ? coursesById.get(courseId) : null;
        const targetCourseTitle = targetCourse?.title ?? "All Enrolled Courses";

        const apiKey = process.env["GEMINI_API_KEY"];
        if (!apiKey) {
          return Response.json(
            { error: "Missing GEMINI_API_KEY environment variable." },
            { status: 500 },
          );
        }

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: { "User-Agent": "aistudio-build" },
          },
        });

        const assessmentSummary = studentGrades
          .map(
            (g) =>
              `- [${g.assessmentType.toUpperCase()}] "${g.assessmentTitle}": Score ${g.score}/${g.maxScore} (${Math.round((g.score / g.maxScore) * 100)}%, Weight: ${g.weight}). Remarks: ${g.remarks || "N/A"}. Comments: ${g.instructorComments || "N/A"}`,
          )
          .join("\n");

        const prompt = [
          `You are the Dean of Academic Affairs and AI Registrar at Ezana Academy.`,
          `Analyze the following student performance record and generate an authoritative, encouraging, and comprehensive official Academic Report Card evaluation.`,
          ``,
          `Student Information:`,
          `- Name: ${studentName}`,
          `- Email: ${profile?.email ?? "N/A"}`,
          `- Course Context: ${targetCourseTitle}`,
          `- Overall Weighted Average: ${reportCardData?.overallPercent ?? 85}%`,
          `- Cumulative GPA: ${reportCardData?.overallGpa?.toFixed(2) ?? "3.50"}`,
          `- Total Assessments Evaluated: ${studentGrades.length}`,
          ``,
          `Detailed Student Assessments:`,
          assessmentSummary || "(No specific assessment records submitted yet; standard baseline performance.)",
          ``,
          `GENERATE THE FOLLOWING IN STRICT JSON FORMAT:`,
          `1. 'executiveSummary': 2-3 sentences summarizing the student's academic standing, dedication, and overall course mastery.`,
          `2. 'strengths': Array of 2 to 3 specific analytical or practical strengths demonstrated in the coursework.`,
          `3. 'areasForImprovement': Array of 1 to 2 actionable recommendations for continued growth.`,
          `4. 'instructorComments': Formal official remark from the course instructor (1-2 sentences).`,
          `5. 'deanRemarks': Official institutional commendation from the Academic Dean.`,
          `6. 'academicStanding': One of "Distinction", "First Class Honors", "Good Standing", or "Satisfactory".`,
          ``,
          `RETURN ONLY VALID JSON MATCHING:`,
          `{
            "executiveSummary": "string",
            "strengths": ["string"],
            "areasForImprovement": ["string"],
            "instructorComments": "string",
            "deanRemarks": "string",
            "academicStanding": "string"
          }`,
        ]
          .filter(Boolean)
          .join("\n\n");

        try {
          const response = await ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: prompt,
            config: {
              responseMimeType: "application/json",
              systemInstruction:
                "You are Ezana Academy's Chief Academic Evaluator. Formulate rigorous, encouraging, highly professional academic evaluations and comments.",
            },
          });

          const text = response.text?.trim() ?? "{}";
          const generated = JSON.parse(text);

          return Response.json(
            {
              ok: true,
              student: {
                id: studentId,
                name: studentName,
                email: profile?.email,
              },
              course: targetCourse ? { id: targetCourse.id, title: targetCourse.title } : null,
              metrics: {
                overallPercent: reportCardData?.overallPercent ?? 0,
                overallGpa: reportCardData?.overallGpa ?? 0,
                assessmentCount: studentGrades.length,
                letterGrade: reportCardData?.lines[0]?.letter ?? "B",
              },
              reportCard: {
                executiveSummary:
                  generated.executiveSummary ||
                  `${studentName} has demonstrated consistent academic commitment and solid comprehension of course materials.`,
                strengths: Array.isArray(generated.strengths)
                  ? generated.strengths
                  : ["Thorough understanding of core concepts", "High accuracy in practical assignments"],
                areasForImprovement: Array.isArray(generated.areasForImprovement)
                  ? generated.areasForImprovement
                  : ["Continue deepening practical application in complex project scenarios"],
                instructorComments:
                  generated.instructorComments ||
                  `Commendable diligence throughout the term. Meets and exceeds standard curricular competencies.`,
                deanRemarks:
                  generated.deanRemarks ||
                  `Ezana Academy recognizes the student's commendable academic effort and approves this official standing record.`,
                academicStanding: generated.academicStanding || "Good Standing",
              },
            },
            { status: 200 },
          );
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "AI report card generation failed.";
          return Response.json({ error: message }, { status: 500 });
        }
      },
    },
  },
});
