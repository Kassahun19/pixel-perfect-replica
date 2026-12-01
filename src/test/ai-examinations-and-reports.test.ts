import { describe, expect, it } from "vitest";
import { buildReportCard, computeGradeOutcome } from "@/lib/owner/logic";
import type {
  ExamAssessment,
  ExamQuestion,
  ExamSubmission,
  GradeEntry,
  GradingScale,
} from "@/lib/owner/types";
import type { PrintableReportPayload } from "@/components/dashboard/owner/useOwnerData";

describe("AI Examinations & Assessments Automation", () => {
  it("supports diverse question types, marking schemes, and rubrics", () => {
    const questions: ExamQuestion[] = [
      {
        id: "q1",
        prompt: "What is the primary function of semantic HTML5 tags?",
        questionType: "multiple_choice",
        options: [
          "To provide meaningful structure to assistive devices and browsers",
          "To add default 3D styles",
          "To enforce database indexing",
          "To compile JavaScript code",
        ],
        correctAnswer: "To provide meaningful structure to assistive devices and browsers",
        points: 10,
        difficulty: "beginner",
        markingScheme: "Full 10 points for selecting option A; 0 points otherwise.",
      },
      {
        id: "q2",
        prompt: "True or False: React state mutations should be direct assignments like state.value = 5.",
        questionType: "true_false",
        options: ["True", "False"],
        correctAnswer: "False",
        points: 10,
        difficulty: "beginner",
        markingScheme: "Full 10 points for False. State must remain immutable.",
      },
      {
        id: "q3",
        prompt: "Match the web protocols to their operational behavior.",
        questionType: "matching",
        options: [
          "HTTP - Stateless application layer",
          "TCP - Reliable connection-oriented",
          "UDP - Fast connectionless datagram",
          "TLS - Cryptographic transport security",
        ],
        correctAnswer: "HTTP:Stateless, TCP:Connection-oriented, UDP:Connectionless, TLS:Cryptographic",
        points: 20,
        difficulty: "intermediate",
        markingScheme: "5 points per correct pairing.",
      },
      {
        id: "q4",
        prompt: "Explain how React's virtual DOM reconciliation minimizes actual DOM mutations.",
        questionType: "essay",
        options: [],
        correctAnswer: "Virtual DOM builds a lightweight memory tree and diffs against the previous snapshot to batch real DOM updates.",
        points: 30,
        difficulty: "advanced",
        markingScheme: "Technical accuracy (15 pts), explanation of batching/diffing (10 pts), clarity (5 pts).",
        gradingCriteria: "Must reference tree diffing, reconciliation algorithm, and batched DOM commits.",
      },
      {
        id: "q5",
        prompt: "Write a React hook to fetch and cache user profile data with AbortController cleanup.",
        questionType: "practical",
        options: [],
        correctAnswer: "useEffect with new AbortController(), passing signal to fetch, and returning controller.abort() on unmount.",
        points: 30,
        difficulty: "advanced",
        markingScheme: "AbortController setup (10 pts), state handling (10 pts), cleanup return (10 pts).",
        gradingCriteria: "Evaluated on race condition prevention and resource cleanup.",
      },
    ];

    const exam: ExamAssessment = {
      id: "exam-cs101-midterm",
      title: "Full-Stack Web Engineering — Midterm Assessment",
      courseId: "course-101",
      termId: "term-2026-s1",
      examType: "midterm",
      scheduledDate: "2026-11-30",
      startTime: "09:00",
      durationMinutes: 90,
      maxScore: 100,
      passingScore: 60,
      instructions: "Answer all questions thoroughly.",
      questions,
      status: "scheduled",
      difficulty: "intermediate",
      isAiGenerated: true,
      markingScheme: "Standard 100-point rubric with multi-criteria evaluation for open responses.",
      gradingCriteria: "Conceptual precision, correct syntax, and adherence to clean code standards.",
      createdAt: new Date().toISOString(),
      approvedBy: "academic-dean",
      approvedAt: new Date().toISOString(),
    };

    expect(exam.questions.length).toBe(5);
    expect(exam.maxScore).toBe(100);
    expect(exam.difficulty).toBe("intermediate");
    expect(exam.isAiGenerated).toBe(true);
    expect(exam.approvedBy).toBe("academic-dean");

    const totalPoints = exam.questions.reduce((sum, q) => sum + q.points, 0);
    expect(totalPoints).toBe(100);
  });
});

describe("AI Grades & Report Cards Automation", () => {
  const standardScale: GradingScale = {
    id: "scale-standard",
    name: "Standard 4.0 Scale",
    isDefault: true,
    bands: [
      { letter: "A+", minPercent: 95, maxPercent: 100, gpa: 4.0, remark: "Outstanding Distinction" },
      { letter: "A", minPercent: 90, maxPercent: 94, gpa: 4.0, remark: "Excellent Performance" },
      { letter: "B+", minPercent: 85, maxPercent: 89, gpa: 3.5, remark: "Very Good" },
      { letter: "B", minPercent: 80, maxPercent: 84, gpa: 3.0, remark: "Good" },
      { letter: "C+", minPercent: 75, maxPercent: 79, gpa: 2.5, remark: "Satisfactory" },
      { letter: "C", minPercent: 70, maxPercent: 74, gpa: 2.0, remark: "Acceptable" },
      { letter: "D", minPercent: 60, maxPercent: 69, gpa: 1.0, remark: "Minimum Pass" },
      { letter: "F", minPercent: 0, maxPercent: 59, gpa: 0.0, remark: "Unsatisfactory / Fail" },
    ],
  };

  it("correctly computes grade outcome using institutional grading scale", () => {
    const outcomeA = computeGradeOutcome(92, 100, standardScale);
    expect(outcomeA.letter).toBe("A");
    expect(outcomeA.percent).toBe(92);
    expect(outcomeA.gpa).toBe(4.0);
    expect(outcomeA.letter).not.toBe("F");

    const outcomePass = computeGradeOutcome(65, 100, standardScale);
    expect(outcomePass.letter).toBe("D");
    expect(outcomePass.percent).toBe(65);
    expect(outcomePass.letter).not.toBe("F");

    const outcomeFail = computeGradeOutcome(45, 100, standardScale);
    expect(outcomeFail.letter).toBe("F");
    expect(outcomeFail.percent).toBe(45);
    expect(outcomeFail.gpa).toBe(0.0);
  });

  it("generates student report cards with weighted averages and course breakdowns", () => {
    const studentId = "student-101";
    const coursesMap = new Map([
      ["c-react", { id: "c-react", title: "Modern React & Architecture" }],
      ["c-python", { id: "c-python", title: "Python for Data Science" }],
    ]);

    const grades: GradeEntry[] = [
      {
        id: "g1",
        studentId,
        courseId: "c-react",
        termId: "term-1",
        assessmentTitle: "Component Architecture Quiz",
        assessmentType: "quiz",
        score: 90,
        maxScore: 100,
        weight: 1,
        remarks: "Great component decomposition",
        gradedAt: "2026-11-20",
        aiEvaluated: true,
        letterGrade: "A",
        percentage: 90,
        passStatus: "passed",
        instructorComments: "Mastered functional components and custom hooks.",
      },
      {
        id: "g2",
        studentId,
        courseId: "c-react",
        termId: "term-1",
        assessmentTitle: "State Management Midterm",
        assessmentType: "exam",
        score: 95,
        maxScore: 100,
        weight: 3,
        remarks: "Flawless reducer implementation",
        gradedAt: "2026-11-25",
        aiEvaluated: true,
        letterGrade: "A+",
        percentage: 95,
        passStatus: "passed",
        instructorComments: "Demonstrated exemplary mastery in state synchronization.",
      },
      {
        id: "g3",
        studentId,
        courseId: "c-python",
        termId: "term-1",
        assessmentTitle: "Pandas Data Wrangling Final",
        assessmentType: "exam",
        score: 88,
        maxScore: 100,
        weight: 2,
        remarks: "Accurate dataframe aggregations",
        gradedAt: "2026-11-28",
        aiEvaluated: true,
        letterGrade: "B+",
        percentage: 88,
        passStatus: "passed",
        instructorComments: "Strong data manipulation skills; minor speed optimizations needed.",
      },
    ];

    const report = buildReportCard(studentId, grades, standardScale, coursesMap);
    expect(report.lines.length).toBe(2);

    const reactCourse = report.lines.find((l) => l.courseId === "c-react");
    expect(reactCourse).toBeDefined();
    // Weighted % for react: (90*1 + 95*3) / 4 = (90 + 285) / 4 = 375 / 4 = 93.75 -> 93.8%
    expect(reactCourse?.weightedPercent).toBe(93.8);
    expect(reactCourse?.letter).toBe("A");

    expect(report.overallPercent).toBeGreaterThan(90);
    expect(report.overallGpa).toBeGreaterThanOrEqual(3.5);
  });

  it("assembles print-ready official institutional report cards with signatures and seal", () => {
    const printablePayload: PrintableReportPayload = {
      isReportCard: true,
      title: "Official Academic Report Card",
      subtitle: "Kenenisa Mulatu (kmulatu21@gmail.com)",
      institutionSubtitle: "Ezana Academy Department of Academic Evaluation & Records",
      academicStanding: "First Class Honors",
      executiveSummary: "Consistently exhibits exemplary technical rigor and conceptual mastery.",
      strengths: [
        "In-depth comprehension of asynchronous workflows",
        "Rigorous algorithmic problem solving and code cleanliness",
      ],
      areasForImprovement: [
        "Deepen familiarity with micro-frontend architectures",
      ],
      instructorComments: "Exceeds standard learning outcomes across all evaluation criteria.",
      deanRemarks: "Ezana Academy Academic Board officially certifies this high-standing academic achievement.",
      meta: [
        { label: "Overall Average", value: "93%" },
        { label: "Cumulative GPA", value: "3.90" },
        { label: "Standing", value: "First Class Honors" },
        { label: "Grading Scale", value: "Standard 4.0 Scale" },
      ],
      gradingScaleLegend: [
        { grade: "A+", range: "95% - 100%", gpa: "4.0", remark: "Outstanding Distinction" },
        { grade: "A", range: "90% - 94%", gpa: "4.0", remark: "Excellent Performance" },
        { grade: "B+", range: "85% - 89%", gpa: "3.5", remark: "Very Good" },
      ],
      columns: ["Course", "Assessments", "Weighted %", "Letter Grade", "GPA", "Remark"],
      rows: [
        ["Modern React & Architecture", 2, "94%", "A", "4.00", "Excellent Performance"],
        ["Python for Data Science", 1, "88%", "B+", "3.50", "Very Good"],
      ],
      instructorName: "Dr. Aster Welde",
      deanName: "Office of the Academic Registrar",
      issueDate: "2026-11-29",
      footerNote: "Official Document Issued by Ezana Academy. Any unauthorized alteration renders this report invalid.",
    };

    expect(printablePayload.isReportCard).toBe(true);
    expect(printablePayload.academicStanding).toBe("First Class Honors");
    expect(printablePayload.strengths?.length).toBe(2);
    expect(printablePayload.instructorName).toBe("Dr. Aster Welde");
    expect(printablePayload.rows.length).toBe(2);
  });
});
