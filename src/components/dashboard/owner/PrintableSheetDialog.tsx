import { Award, CheckCircle2, FileText, Printer, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PrintableReportPayload } from "./useOwnerData";

export function PrintableSheetDialog({
  payload,
  academyName = "Ezana Academy",
  onClose,
}: {
  payload: PrintableReportPayload | null;
  academyName?: string;
  onClose: () => void;
}) {
  const isReportCard = payload?.isReportCard ?? false;
  const issueDateFormatted = payload?.issueDate
    ? new Date(payload.issueDate).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : new Date().toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      });

  return (
    <Dialog open={!!payload} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto print:max-h-none print:max-w-none print:border-0 print:p-0 print:shadow-none">
        <DialogHeader className="print:hidden">
          <div className="flex items-center justify-between gap-3 pr-6">
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <FileText className="h-4 w-4 text-emerald-700" />
              {payload?.title ?? "Printable Document"}
            </DialogTitle>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="emerald"
                size="sm"
                onClick={() => window.print()}
                className="shadow-sm"
              >
                <Printer className="h-4 w-4 mr-1.5" /> Print / Save as PDF
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                <X className="h-4 w-4 mr-1" /> Close
              </Button>
            </div>
          </div>
        </DialogHeader>

        {payload && (
          <div className="rounded-xl border border-border bg-white p-6 sm:p-8 text-slate-900 print:border-0 print:p-6 print:text-black">
            {/* Official Institutional Header */}
            <div className="border-b-2 border-emerald-800 pb-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-800 text-amber-300 shadow-sm print:border print:border-emerald-800">
                    <Award className="h-7 w-7" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-serif text-xl font-bold tracking-tight text-emerald-950 uppercase sm:text-2xl">
                        {academyName}
                      </span>
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-900 uppercase">
                        Official Academic Record
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-600">
                      {payload.institutionSubtitle ||
                        "Office of Academic Affairs & E-Learning Accreditation"}
                    </p>
                    <h1 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl">
                      {payload.title}
                    </h1>
                    <p className="text-xs text-slate-600">{payload.subtitle}</p>
                  </div>
                </div>

                <div className="text-right text-xs">
                  <div className="inline-block rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left">
                    <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                      Issue Date
                    </p>
                    <p className="font-semibold text-slate-800">{issueDateFormatted}</p>
                    {payload.academicStanding && (
                      <>
                        <p className="mt-1 text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                          Academic Standing
                        </p>
                        <p className="font-bold text-emerald-800">{payload.academicStanding}</p>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Metadata Summary Banner */}
            {payload.meta && payload.meta.length > 0 && (
              <div className="mt-5 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-4">
                {payload.meta.map((item) => (
                  <div key={item.label} className="border-r border-slate-200/80 pr-2 last:border-r-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      {item.label}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* AI Academic Evaluation Section if Report Card */}
            {isReportCard && (payload.executiveSummary || payload.strengths?.length) && (
              <div className="mt-5 space-y-3 rounded-lg border border-emerald-100 bg-emerald-50/40 p-4 text-xs">
                {payload.executiveSummary && (
                  <div>
                    <h3 className="font-bold uppercase tracking-wider text-emerald-900 text-[11px]">
                      Academic Evaluation & Performance Overview
                    </h3>
                    <p className="mt-1 leading-relaxed text-slate-700">
                      {payload.executiveSummary}
                    </p>
                  </div>
                )}

                <div className="grid gap-3 pt-1 sm:grid-cols-2">
                  {payload.strengths && payload.strengths.length > 0 && (
                    <div className="rounded bg-white/80 p-2.5 border border-emerald-200/60">
                      <p className="font-bold text-emerald-900 text-[10px] uppercase tracking-wider flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" /> Key Competencies & Strengths
                      </p>
                      <ul className="mt-1.5 list-inside list-disc space-y-1 text-slate-700">
                        {payload.strengths.map((str, i) => (
                          <li key={i}>{str}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {payload.areasForImprovement && payload.areasForImprovement.length > 0 && (
                    <div className="rounded bg-white/80 p-2.5 border border-emerald-200/60">
                      <p className="font-bold text-slate-800 text-[10px] uppercase tracking-wider">
                        Recommended Growth Areas
                      </p>
                      <ul className="mt-1.5 list-inside list-disc space-y-1 text-slate-700">
                        {payload.areasForImprovement.map((area, i) => (
                          <li key={i}>{area}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Course Assessments Table */}
            <div className="mt-5 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b-2 border-emerald-800 bg-slate-100 text-slate-900 font-semibold">
                    {payload.columns.map((col) => (
                      <th key={col} className="px-3 py-2.5 text-slate-900">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {payload.rows.map((row, idx) => (
                    <tr key={idx} className={idx % 2 === 0 ? "bg-white" : "bg-slate-50/50"}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2.5 text-slate-800 tabular-nums">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {payload.rows.length === 0 && (
                    <tr>
                      <td
                        colSpan={payload.columns.length}
                        className="px-3 py-8 text-center text-slate-500"
                      >
                        No assessment records recorded for this term.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Official Remarks */}
            {(payload.instructorComments || payload.deanRemarks) && (
              <div className="mt-5 grid gap-3 text-xs sm:grid-cols-2">
                {payload.instructorComments && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Instructor Assessment Remarks
                    </p>
                    <p className="mt-1 italic text-slate-700">
                      "{payload.instructorComments}"
                    </p>
                  </div>
                )}
                {payload.deanRemarks && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Academic Board / Dean Endorsement
                    </p>
                    <p className="mt-1 italic text-slate-700">
                      "{payload.deanRemarks}"
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Grading Scale Legend */}
            {payload.gradingScaleLegend && payload.gradingScaleLegend.length > 0 && (
              <div className="mt-5 border-t border-slate-200 pt-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Institutional Grading Scale Reference
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2 text-[10px]">
                  {payload.gradingScaleLegend.map((g) => (
                    <span
                      key={g.grade}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700"
                    >
                      <strong className="text-emerald-900">{g.grade}</strong>: {g.range} ({g.gpa} GPA) · {g.remark}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Official Signatures & Verification Seal Block */}
            <div className="mt-8 border-t-2 border-slate-300 pt-6">
              <div className="grid grid-cols-3 items-end gap-6 text-xs text-slate-700">
                {/* Instructor Signature */}
                <div className="space-y-1">
                  <div className="h-10 border-b border-dashed border-slate-400 flex items-end pb-1 font-serif italic text-slate-600">
                    {payload.instructorName || "Faculty Instructor"}
                  </div>
                  <p className="font-semibold text-slate-900">
                    {payload.instructorName || "Course Instructor"}
                  </p>
                  <p className="text-[10px] text-slate-500">Instructor of Record / Department</p>
                </div>

                {/* Academy Seal Stamp */}
                <div className="flex flex-col items-center justify-center text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-emerald-800 bg-emerald-50 text-emerald-900 shadow-inner">
                    <div className="flex flex-col items-center">
                      <ShieldCheck className="h-6 w-6 text-emerald-800" />
                      <span className="text-[7px] font-extrabold tracking-widest uppercase">
                        VERIFIED
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 font-serif text-[10px] font-bold tracking-wider text-emerald-950 uppercase">
                    Ezana Academy
                  </p>
                  <p className="text-[8px] text-slate-500">Seal of Academic Record</p>
                </div>

                {/* Dean Signature */}
                <div className="space-y-1 text-right">
                  <div className="h-10 border-b border-dashed border-slate-400 flex items-end justify-end pb-1 font-serif italic text-slate-600">
                    {payload.deanName || "Academic Registrar"}
                  </div>
                  <p className="font-semibold text-slate-900">
                    {payload.deanName || "Dean of Academic Affairs"}
                  </p>
                  <p className="text-[10px] text-slate-500">Office of the Registrar</p>
                </div>
              </div>

              {payload.footerNote && (
                <p className="mt-6 border-t border-slate-100 pt-2 text-center text-[10px] text-slate-500">
                  {payload.footerNote}
                </p>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
