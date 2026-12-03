import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { PageHero, PublicLayout } from "@/components/site/PublicLayout";
import { CourseCard } from "@/components/site/CourseCard";
import { Input } from "@/components/ui/input";
import { categoriesQuery, coursesQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/courses/")({
  head: () => ({
    meta: [
      { title: "Courses — Ezana Academy" },
      {
        name: "description",
        content:
          "Browse every Ezana Academy course: web development, data science, design, mathematics, business and English.",
      },
      { property: "og:title", content: "All courses — Ezana Academy" },
      {
        property: "og:description",
        content: "Every course includes 1 free preview video. Unlock the full course for ETB 1,000.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(coursesQuery),
      context.queryClient.ensureQueryData(categoriesQuery),
    ]);
  },
  component: Courses,
});

function Courses() {
  const { data: coursesRaw } = useSuspenseQuery(coursesQuery);
  const { data: categoriesRaw } = useSuspenseQuery(categoriesQuery);
  const categories = Array.isArray(categoriesRaw) ? categoriesRaw : [];
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");

  const filtered = useMemo(() => {
    const courses = Array.isArray(coursesRaw) ? coursesRaw : [];
    return courses.filter(
      (c) =>
        (cat === "all" || c.category?.slug === cat) &&
        (q.trim() === "" ||
          `${c.title} ${c.short_description}`.toLowerCase().includes(q.toLowerCase())),
    );
  }, [coursesRaw, q, cat]);

  return (
    <PublicLayout>
      <PageHero
        eyebrow="Courses"
        title={
          <>
            Find the course that <span className="text-gold-gradient">moves you forward.</span>
          </>
        }
        subtitle="Every course opens with 1 free preview tutorial video. Free courses are unlocked for all students, and paid courses unlock with a single one-time payment."
      />
      <section className="mx-auto max-w-6xl px-5 py-12 sm:px-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-2">
            {[{ slug: "all", name: "All" }, ...categories].map((c) => (
              <button
                key={c.slug}
                onClick={() => setCat(c.slug)}
                className={cn(
                  "cursor-pointer whitespace-nowrap rounded-full px-4 py-2 text-[15px] font-bold transition-all duration-300",
                  cat === c.slug
                    ? "bg-emerald-gradient -translate-y-0.5 text-white shadow-[0_6px_20px_rgba(80,120,255,0.45)]"
                    : "border border-white/15 bg-white/[0.05] text-[#cdd4f5] hover:-translate-y-0.5 hover:border-white/30 hover:text-white",
                )}
              >
                {c.name}
              </button>
            ))}
          </div>
          <div className="relative w-full md:w-80">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#aab2d8]" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search courses…"
              className="h-11 rounded-full border-white/15 bg-[#0b1130]/90 pl-10 text-base text-foreground placeholder:text-[#aab2d8]"
            />
          </div>
        </div>
        {filtered.length === 0 ? (
          <div className="cosmic-card tab-panel-enter mt-14 rounded-2xl p-14 text-center text-lg text-[#aab2d8]">
            No courses match your search.
          </div>
        ) : (
          <div key={cat} className="tab-panel-enter mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((c, i) => (
              <CourseCard key={c.id} course={c} index={i} />
            ))}
          </div>
        )}
      </section>
    </PublicLayout>
  );
}
