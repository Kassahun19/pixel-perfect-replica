import { useEffect } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, Crown, PlayCircle, Signal } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PublicLayout } from "@/components/site/PublicLayout";
import { Button } from "@/components/ui/button";
import { courseQuery } from "@/lib/queries";
import { FREE_LESSON_LIMIT, formatETB } from "@/lib/access";
import { formatCourseDuration } from "@/lib/syllabus";
import { useAuth } from "@/lib/auth";
import { checkCourseUnlockedForUser, subscribeToUserPaymentUnlocks } from "@/lib/payments/unlock";
import { CourseThumbnail } from "@/components/site/CourseThumbnail";
import { CourseSyllabus } from "@/components/site/CourseSyllabus";
import { CourseRating } from "@/components/site/CourseRating";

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
        <h1 className="text-4xl font-semibold">Course not found</h1>
        <Button asChild variant="emerald" className="mt-6">
          <Link to="/courses">Back to courses</Link>
        </Button>
      </div>
    </PublicLayout>
  ),
  errorComponent: () => <PublicLayout><div role="alert" className="mx-auto max-w-xl px-4 py-20">This course couldn’t be loaded. Please try again.</div></PublicLayout>,
  component: CourseDetail,
});

function CourseDetail() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(courseQuery(slug));
  const { user, isStaff, roles, hasFreeCourseAccess } = useAuth();
  const queryClient = useQueryClient();
  const courseId = data?.course.id;

  const { data: unlockedFromDb = false } = useQuery({
    queryKey: ["unlocked", courseId, user?.id, isStaff, hasFreeCourseAccess],
    enabled: !!courseId && !!user && !hasFreeCourseAccess,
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
      }),
  });
  const unlocked = hasFreeCourseAccess || unlockedFromDb;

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
      <section className="relative overflow-hidden bg-hero text-deep-foreground">
        <div className="pattern-dots absolute inset-0 opacity-40" />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.4fr_1fr] lg:py-24">
          <div className="animate-fade-up">
            {course.category && (
              <span className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-gold">
                {course.category.name}
              </span>
            )}
            <h1 className="mt-5 text-4xl font-semibold leading-tight md:text-6xl">
              {course.title}
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-deep-muted">{course.description}</p>
            <div className="mt-8 flex flex-wrap gap-6 text-sm">
              <span className="flex items-center gap-2">
                <PlayCircle className="h-4 w-4 text-gold" />
                {lessons.length} videos
              </span>
              <span className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-gold" />
                {formatCourseDuration(totalMin, course.duration_hours)} of video
              </span>
              <span className="flex items-center gap-2">
                <Signal className="h-4 w-4 text-gold" />
                {course.level}
              </span>
            </div>
          </div>
          <div className="animate-fade-up rounded-3xl border border-gold/30 bg-card p-3 text-card-foreground shadow-elegant [animation-delay:150ms]">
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
                  <p className="text-sm font-semibold text-success">
                    {hasFreeCourseAccess
                      ? `Free creator access · All ${lessons.length} videos unlocked`
                      : `Full course unlocked · All ${lessons.length} videos ready`}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {hasFreeCourseAccess
                      ? "Owner, Admin, and Instructor accounts automatically have full access to every course."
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
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    {FREE_LESSON_LIMIT === 1
                      ? "First video free preview · Full course"
                      : `First ${FREE_LESSON_LIMIT} videos free · Full course`}
                  </p>
                  <p className="font-display text-4xl font-semibold text-primary">{formatETB()}</p>
                  <div className="mt-5 grid gap-2">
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
        <div className="pattern-tibeb h-1.5 w-full opacity-70" />
      </section>

      <section className="mx-auto grid max-w-7xl items-start gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.45fr_1fr] lg:gap-12">
        <CourseSyllabus
          lessons={lessons}
          courseSlug={course.slug}
          isSignedIn={!!user}
          unlocked={unlocked}
        />
        <aside className="lg:sticky lg:top-24">
          <h2 className="text-3xl font-semibold">What you'll learn</h2>
          <ul className="mt-6 space-y-3">
            {course.objectives.map((o) => (
              <li key={o} className="flex gap-3 rounded-xl bg-secondary/60 p-4">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" />
                <span className="text-sm">{o}</span>
              </li>
            ))}
          </ul>
          <div className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-soft">
            {unlocked ? (
              <>
                <p className="text-sm font-semibold text-foreground">All course videos unlocked</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {hasFreeCourseAccess
                    ? "Included free with your creator role — no payment required."
                    : "Every video lesson in this course is unlocked on your account."}
                </p>
                <Button asChild variant="emerald" className="mt-4 w-full">
                  <Link to="/dashboard/learn/$slug" params={{ slug: course.slug }}>
                    <PlayCircle /> Open course player
                  </Link>
                </Button>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold text-foreground">Ready to unlock every lesson?</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Get instant access to all {lessons.length} videos in this course with Ezana Pro.
                </p>
                <Button asChild variant="hero" className="mt-4 w-full">
                  <Link to="/pro" search={{ course: course.slug }}>
                    <Crown /> Unlock full course · {formatETB()}
                  </Link>
                </Button>
              </>
            )}
          </div>
          <CourseRating courseId={course.id} />
        </aside>
      </section>
    </PublicLayout>
  );
}
