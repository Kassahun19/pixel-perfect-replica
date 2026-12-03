import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Lock,
  PlayCircle,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { isFreeLesson } from "@/lib/access";
import {
  filterAndSortLessons,
  formatMinutesSummary,
  getPageNumbers,
  type LessonAccessFilter,
  type LessonSortOption,
  type SyllabusLesson,
} from "@/lib/syllabus";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type Props = {
  lessons: SyllabusLesson[];
  courseSlug: string;
  isSignedIn: boolean;
  unlocked?: boolean;
  isFreeCourse?: boolean;
};

const ROW_SIZE_OPTIONS = [8, 10, 15, 25, 0] as const;

export function CourseSyllabus({
  lessons,
  courseSlug,
  isSignedIn,
  unlocked = false,
  isFreeCourse = false,
}: Props) {
  const [query, setQuery] = useState("");
  const [accessFilter, setAccessFilter] = useState<LessonAccessFilter>("all");
  const [sortBy, setSortBy] = useState<LessonSortOption>("order-asc");
  const [rowsPerPage, setRowsPerPage] = useState<number>(10);
  const [page, setPage] = useState<number>(1);

  const freeCount = useMemo(
    () => (isFreeCourse ? lessons.length : lessons.filter((_, i) => isFreeLesson(i)).length),
    [isFreeCourse, lessons],
  );
  const proCount = lessons.length - freeCount;

  const processed = useMemo(
    () => filterAndSortLessons(lessons, { query, accessFilter, sortBy }),
    [lessons, query, accessFilter, sortBy],
  );

  const totalFilteredMinutes = useMemo(
    () => processed.reduce((sum, l) => sum + Math.max(0, l.duration_minutes), 0),
    [processed],
  );

  const effectivePageSize = rowsPerPage === 0 ? Math.max(1, processed.length) : rowsPerPage;
  const totalPages = Math.max(1, Math.ceil(processed.length / effectivePageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [query, accessFilter, sortBy, rowsPerPage, courseSlug]);

  const startIndex = (safePage - 1) * effectivePageSize;
  const visibleLessons = processed.slice(startIndex, startIndex + effectivePageSize);
  const showingFrom = processed.length === 0 ? 0 : startIndex + 1;
  const showingTo = startIndex + visibleLessons.length;
  const pageNumbers = getPageNumbers(safePage, totalPages);
  const hasActiveFilters =
    query.trim().length > 0 || accessFilter !== "all" || sortBy !== "order-asc";

  function resetFilters() {
    setQuery("");
    setAccessFilter("all");
    setSortBy("order-asc");
    setPage(1);
  }

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
            Curriculum
          </p>
          <h2 className="mt-1 text-3xl font-black text-white">Course content</h2>
          <p className="mt-1.5 text-base text-[#aab2d8] tabular-nums">
            {processed.length} of {lessons.length} video{lessons.length === 1 ? "" : "s"}
            <span aria-hidden="true"> · </span>
            {formatMinutesSummary(totalFilteredMinutes)} total
          </p>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#27d7f0] transition-colors hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset filters
          </button>
        )}
      </div>

      {/* Filter & toolbar surface */}
      <div className="cosmic-card mt-5 space-y-3 rounded-2xl p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#aab2d8]"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter lessons by title or topic…"
              aria-label="Filter lessons by title or topic"
              className="h-10 w-full rounded-xl border border-white/15 bg-[#070b22]/80 pl-9 pr-9 text-base text-foreground placeholder:text-[#aab2d8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear lesson search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#aab2d8] transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-sm font-medium text-[#aab2d8]">
              <ArrowUpDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">Sort lessons</span>
              <select
                aria-label="Sort lessons"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as LessonSortOption)}
                className="h-10 rounded-xl border border-white/15 bg-[#070b22]/80 px-3 text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="order-asc">Lesson order (1 → {lessons.length})</option>
                <option value="order-desc">Reverse ({lessons.length} → 1)</option>
                <option value="duration-asc">Shortest first</option>
                <option value="duration-desc">Longest first</option>
              </select>
            </label>

            <label className="flex items-center gap-1.5 text-sm font-medium text-[#aab2d8]">
              <span className="hidden sm:inline">Rows</span>
              <select
                aria-label="Lessons per page"
                value={rowsPerPage}
                onChange={(e) => setRowsPerPage(Number(e.target.value))}
                className="h-10 rounded-xl border border-white/15 bg-[#070b22]/80 px-2.5 text-sm font-bold tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {ROW_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size === 0 ? `All (${lessons.length})` : `${size} / page`}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Access filter tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
          <div
            role="tablist"
            aria-label="Filter lessons by access"
            className="inline-flex flex-wrap items-center gap-1.5"
          >
            {(
              [
                { id: "all", label: `All (${lessons.length})` },
                { id: "free", label: `Free previews (${freeCount})` },
                { id: "pro", label: `Ezana Pro (${proCount})` },
              ] as const
            ).map((tab) => {
              const active = accessFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setAccessFilter(tab.id)}
                  className={cn(
                    "whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-bold transition-all cursor-pointer",
                    active
                      ? "bg-emerald-gradient text-white shadow-[0_6px_18px_rgba(80,120,255,0.45)]"
                      : "border border-white/12 bg-white/[0.04] text-[#cdd4f5] hover:border-white/25 hover:text-white",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <p className="text-sm text-[#aab2d8] tabular-nums">
            Showing {showingFrom}–{showingTo} of {processed.length}
          </p>
        </div>
      </div>

      {/* Lesson list */}
      {visibleLessons.length > 0 ? (
        <ol className="cosmic-card mt-4 divide-y divide-white/10 overflow-hidden rounded-2xl">
          {visibleLessons.map((l) => {
            const lessonNumber = String(l.originalIndex + 1).padStart(2, "0");
            const durationText = l.duration_minutes > 0 ? formatMinutesSummary(l.duration_minutes) : "< 1 min";
            const accessible = isFreeCourse || l.isFree || unlocked;
            const freeLabel = isFreeCourse || l.isFree;
            const rowBody = (
              <>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] font-display text-sm font-black tabular-nums text-[#27d7f0] transition-colors group-hover:bg-emerald-gradient group-hover:text-white">
                  {lessonNumber}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-base font-bold leading-snug text-foreground transition-colors group-hover:text-gold sm:text-[17px]">
                    {l.title}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-sm text-[#aab2d8] tabular-nums sm:hidden">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {durationText}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {freeLabel ? "Free" : unlocked ? "Unlocked" : "Ezana Pro"}
                    </span>
                  </div>
                </div>
                <span className="hidden shrink-0 items-center gap-1.5 text-sm font-medium tabular-nums text-[#aab2d8] sm:inline-flex">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  {durationText}
                </span>
                {accessible ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-bold text-[#2ee59d]">
                    <PlayCircle className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {freeLabel ? "Watch free" : "Unlocked"}
                    </span>
                    <span className="sm:hidden">{freeLabel ? "Free" : "Watch"}</span>
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-[#aab2d8]">
                    <Lock className="h-4 w-4 text-gold" aria-hidden="true" />
                    <span className="hidden sm:inline">Pro</span>
                  </span>
                )}
              </>
            );

            return (
              <li key={l.id}>
                {accessible ? (
                  isSignedIn ? (
                    <Link
                      to="/dashboard/learn/$slug"
                      params={{ slug: courseSlug }}
                      search={{ lesson: l.id }}
                      className="group flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                    >
                      {rowBody}
                    </Link>
                  ) : (
                    <Link
                      to="/register"
                      className="group flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                    >
                      {rowBody}
                    </Link>
                  )
                ) : (
                  <Link
                    to="/pro"
                    search={{ course: courseSlug }}
                    className="group flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                  >
                    {rowBody}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="cosmic-card mt-4 rounded-2xl p-8 text-center">
          <p className="font-display text-lg font-bold text-white">No matching lessons</p>
          <p className="mt-1 text-sm text-[#aab2d8]">
            No lessons match your current search or filter settings.
          </p>
          <Button type="button" variant="outline" size="sm" className="mt-4" onClick={resetFilters}>
            <RotateCcw className="h-3.5 w-3.5" /> Show all lessons
          </Button>
        </div>
      )}

      {/* Pagination footer */}
      {totalPages > 1 && (
        <nav
          aria-label="Course lessons pagination"
          className="cosmic-card mt-4 flex flex-col items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:flex-row"
        >
          <p className="text-xs font-medium text-[#aab2d8] tabular-nums">
            Page <span className="font-bold text-white">{safePage}</span> of{" "}
            <span className="font-bold text-white">{totalPages}</span>
            <span aria-hidden="true"> · </span>
            {showingFrom}–{showingTo} of {processed.length}
          </p>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPage(1)}
              disabled={safePage === 1}
              aria-label="First page"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] text-foreground transition-colors hover:bg-white/10 disabled:pointer-events-none disabled:opacity-40"
            >
              <ChevronsLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              aria-label="Previous page"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 text-xs font-bold text-foreground transition-colors hover:bg-white/10 disabled:pointer-events-none disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Prev</span>
            </button>

            <div className="hidden items-center gap-1 sm:flex">
              {pageNumbers.map((item, idx) =>
                item === "ellipsis" ? (
                  <span key={`ellipsis-${idx}`} className="px-1.5 text-xs text-[#aab2d8]">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setPage(item)}
                    aria-current={item === safePage ? "page" : undefined}
                    className={cn(
                      "inline-flex h-9 min-w-9 items-center justify-center rounded-lg px-2.5 text-xs font-bold tabular-nums transition-colors",
                      item === safePage
                        ? "bg-emerald-gradient text-white shadow-[0_6px_18px_rgba(59,157,255,0.4)]"
                        : "border border-transparent text-[#aab2d8] hover:border-white/15 hover:bg-white/[0.06] hover:text-white",
                    )}
                  >
                    {item}
                  </button>
                ),
              )}
            </div>

            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              aria-label="Next page"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 text-xs font-bold text-foreground transition-colors hover:bg-white/10 disabled:pointer-events-none disabled:opacity-40"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setPage(totalPages)}
              disabled={safePage === totalPages}
              aria-label="Last page"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] text-foreground transition-colors hover:bg-white/10 disabled:pointer-events-none disabled:opacity-40"
            >
              <ChevronsRight className="h-4 w-4" />
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
