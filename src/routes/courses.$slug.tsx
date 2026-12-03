import { useEffect } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, Crown, PlayCircle, Signal } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PublicLayout } from "@/components/site/PublicLayout";
import { Button } from "@/components/ui/button";
import { courseQuery } from "@/lib/queries";
import { FREE_LESSON_LIMIT, formatETB, isCourseFree, resolveCoursePriceEtb } from "@/lib/access";
import { formatCourseDuration } from "@/lib/syllabus";
import { useAuth } from "@/lib/auth";
import { checkCourseUnlockedForUser, subscribeToUserPaymentUnlocks } from "@/lib/payments/unlock";
import { CourseThumbnail } from "@/components/site/CourseThumbnail";
import { CourseSyllabus } from "@/components/site/CourseSyllabus";
import { Reveal } from "@/components/site/MotionPrimitives";

export const Route = createFileRoute("/courses/$slug")({
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(courseQuery(params.slug));
    if (!data) throw notFound();
    return { title: data.course.title, description: data.course.short_description };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.title} — Ezana Academy` : "Course — Ezana Academy" },
      { name: "description", content: loaderData?.description ?? "An Ezana Academy course." },
      {
        property: "og:title",
        content: loaderData ? `${loaderData.title} — Ezana Academy` : "Course — Ezana Academy",
      },
      {
        property: "og:description",
        content: loaderData?.description ?? "An Ezana Academy course.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  notFoundComponent: () => (
    <PublicLayout>
      <div className="mx-auto max-w-xl px-4 py-32 text-center">
        <h1 className="text-4xl font-black text-white">Course not found</h1>
        <Button asChild variant="emerald" className="mt-6">
          <Link to="/courses">Back to courses</Link>
        </Button>
      </div>
    </PublicLayout>
  ),
  component: CourseDetail,
});

function CourseDetail() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(courseQuery(slug));
  const { user, isStaff, roles, hasFreeCourseAccess } = useAuth();
  const queryClient = useQueryClient();
  const courseId = data?.course.id;

  const isFreeCourse = Boolean(data?.course.is_free || isCourseFree(data?.course.price_etb));
  const coursePriceEtb = resolveCoursePriceEtb(data?.course.price_etb);

  const { data: unlockedFromDb = false } = useQuery({
    queryKey: ["unlocked", courseId, user?.id, isStaff, hasFreeCourseAccess, isFreeCourse],
    enabled: !!courseId && !!user && !hasFreeCourseAccess && !isFreeCourse,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
    queryFn: () =>
      checkCourseUnlockedForUser(supabase, {
        courseId,
        userId: user?.id,
        isStaff,
        roles,
        instructorId: data?.course.instructor_id,
        isFreeCourse,
      }),
  });
  const unlocked = hasFreeCourseAccess || (Boolean(user) && isFreeCourse) || unlockedFromDb;

  useEffect(() => {
    if (!user?.id || !courseId) return;
    return subscribeToUserPaymentUnlocks(supabase, user.id, () => {
      void queryClient.invalidateQueries({ queryKey: ["unlocked", courseId, user.id] });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
    });
  }, [courseId, queryClient, user?.id]);

  if (!data) return null;
  const { course, lessons } = data;
  const totalMin = lessons.reduce((a, l) => a + l.duration_minutes, 0);

  return (
    <PublicLayout>
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="relative mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-6 lg:grid-cols-[1.35fr_1fr] lg:py-20">
          <div className="animate-fade-up">
            {course.category && (
              <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
                {course.category.name}
              </p>
            )}
            <h1 className="mt-3 text-3xl font-black leading-tight text-white md:text-5xl">
              {course.title}
            </h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#cdd4f5] md:text-xl">
              {course.description}
            </p>
            <div className="mt-7 flex flex-wrap gap-6 text-base font-semibold text-[#dfe5ff]">
              <span className="flex items-center gap-2">
                <PlayCircle className="h-4 w-4 text-[#3b9dff]" />
                {lessons.length} videos
              </span>
              <span className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#27d7f0]" />
                {formatCourseDuration(totalMin, course.duration_hours)} of video
              </span>
              <span className="flex items-center gap-2">
                <Signal className="h-4 w-4 text-gold" />
                {course.level}
              </span>
            </div>
          </div>

          <div className="cosmic-card animate-fade-up rounded-[24px] p-3 [animation-delay:120ms]">
            <CourseThumbnail
              imageUrl={course.image_url}
              course={course}
              alt={course.title}
              loading="eager"
              className="aspect-video w-full rounded-2xl"
            />
            <div className="p-5">
              {unlocked ? (
                <>
                  <p className="text-base font-bold text-[#2ee59d]">
                    {hasFreeCourseAccess
                      ? `Free creator access · All ${lessons.length} videos unlocked`
                      : isFreeCourse
                        ? `Free course (ETB 0) · All ${lessons.length} videos unlocked`
                        : `Full course unlocked · All ${lessons.length} videos ready`}
                  </p>
                  <p className="mt-1.5 text-sm text-[#aab2d8]">
                    {hasFreeCourseAccess
                      ? "Owner, Admin, and Instructor accounts automatically have full access to every course."
                      : isFreeCourse
                        ? "This course is completely free for all registered students — no payment required."
                        : "Your payment is approved and every video lesson is unlocked."}
                  </p>
                  <div className="mt-5 grid gap-2">
                    <Button asChild variant="emerald" size="lg">
                      <Link to="/dashboard/learn/$slug" params={{ slug: course.slug }}>
                        <PlayCircle /> Watch all videos
                      </Link>
                    </Button>
                  </div>
                </>
              ) : isFreeCourse ? (
                <>
                  <p className="text-base text-[#aab2d8]">
                    Free course · All {lessons.length} videos included
                  </p>
                  <p className="mt-1 font-display text-4xl font-black text-[#2ee59d]">Free · ETB 0</p>
                  <div className="mt-5 grid gap-2">
                    <Button asChild variant="emerald" size="lg">
                      <Link to="/register">Sign up to watch free</Link>
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-base text-[#aab2d8]">
                    {FREE_LESSON_LIMIT === 1
                      ? "First video free preview · Full course"
                      : `First ${FREE_LESSON_LIMIT} videos free · Full course`}
                  </p>
                  <p className="mt-1 font-display text-4xl font-black text-gold-gradient tabular-nums">
                    {formatETB(coursePriceEtb)}
                  </p>
                  <div className="mt-5 grid gap-2.5">
                    {user ? (
                      <Button asChild variant="emerald" size="lg">
                        <Link to="/dashboard/learn/$slug" params={{ slug: course.slug }}>
                          <PlayCircle /> Start watching
                        </Link>
                      </Button>
                    ) : (
                      <Button asChild variant="emerald" size="lg">
                        <Link to="/register">Sign up to watch free</Link>
                      </Button>
                    )}
                    <Button asChild variant="hero" size="lg">
                      <Link to="/pro" search={{ course: course.slug }}>
                        <Crown /> Unlock with Ezana Pro
                      </Link>
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="pattern-tibeb h-[3px] w-full opacity-80" />
      </section>

      <section className="mx-auto grid max-w-6xl items-start gap-10 px-5 py-14 sm:px-6 lg:grid-cols-[1.45fr_1fr] lg:gap-12">
        <CourseSyllabus
          lessons={lessons}
          courseSlug={course.slug}
          isSignedIn={!!user}
          unlocked={unlocked}
          isFreeCourse={isFreeCourse}
        />
        <aside className="lg:sticky lg:top-24">
          <Reveal>
            <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
              Outcomes
            </p>
            <h2 className="mt-1 text-3xl font-black text-white">What you'll learn</h2>
          </Reveal>
          <ul className="mt-5 space-y-3">
            {course.objectives.map((o: string, i: number) => (
              <Reveal
                key={o}
                as="li"
                index={i}
                className="flex gap-3 rounded-2xl border border-white/12 bg-white/[0.05] p-4 transition-all duration-300 hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[0.08]"
              >
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#2ee59d]" />
                <span className="text-base text-[#e4e8ff]">{o}</span>
              </Reveal>
            ))}
          </ul>
          <Reveal index={1} className="cosmic-card lift mt-6 rounded-2xl p-5">
            {unlocked ? (
              <>
                <p className="text-base font-bold text-white">All course videos unlocked</p>
                <p className="mt-1.5 text-sm text-[#aab2d8]">
                  {hasFreeCourseAccess
                    ? "Included free with your creator role — no payment required."
                    : isFreeCourse
                      ? "Included free for all registered students — no payment required."
                      : "Every video lesson in this course is unlocked on your account."}
                </p>
                <Button asChild variant="emerald" className="mt-4 w-full">
                  <Link to="/dashboard/learn/$slug" params={{ slug: course.slug }}>
                    <PlayCircle /> Open course player
                  </Link>
                </Button>
              </>
            ) : isFreeCourse ? (
              <>
                <p className="text-base font-bold text-white">Free course (ETB 0)</p>
                <p className="mt-1.5 text-sm text-[#aab2d8]">
                  Create a free student account to unlock and watch all {lessons.length} videos immediately.
                </p>
                <Button asChild variant="emerald" className="mt-4 w-full">
                  <Link to="/register">Sign up to watch free</Link>
                </Button>
              </>
            ) : (
              <>
                <p className="text-base font-bold text-white">Ready to unlock every lesson?</p>
                <p className="mt-1.5 text-sm text-[#aab2d8]">
                  Get instant access to all {lessons.length} videos in this course with Ezana Pro.
                </p>
                <Button asChild variant="hero" className="mt-4 w-full">
                  <Link to="/pro" search={{ course: course.slug }}>
                    <Crown /> Unlock full course · {formatETB(coursePriceEtb)}
                  </Link>
                </Button>
              </>
            )}
          </Reveal>
        </aside>
      </section>
    </PublicLayout>
  );
}
