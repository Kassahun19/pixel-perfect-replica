import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Lock, PlayCircle } from "lucide-react";
import { PublicLayout } from "@/components/site/PublicLayout";
import { ProPlanCard } from "@/components/site/ProPlanCard";
import { PaymentRequestForm } from "@/components/site/PaymentRequestForm";
import { PaymentAccounts, PayOnlineButton } from "@/components/site/PaymentAccounts";
import { MyPaymentStatus } from "@/components/site/MyPaymentStatus";
import { MobileStickyCta, Reveal } from "@/components/site/MotionPrimitives";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { coursesQuery } from "@/lib/queries";
import { FREE_LESSON_LIMIT, PRO_PRICE_ETB, formatETB, isCourseFree, resolveCoursePriceEtb } from "@/lib/access";

export const Route = createFileRoute("/pro")({
  validateSearch: (s: Record<string, unknown>): { course?: string | undefined } => ({
    course: typeof s["course"] === "string" ? s["course"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Ezana Pro — Unlock the full course for ETB 1,000" },
      { name: "description", content: "Upgrade to Ezana Pro to unlock every tutorial video in a course for a one-time ETB 1,000." },
      { property: "og:title", content: "Ezana Pro — ETB 1,000 per course" },
      { property: "og:description", content: "Unlock every tutorial video in a course with a single payment." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Pro,
});

function Pro() {
  const { course } = Route.useSearch();
  const { user, hasFreeCourseAccess } = useAuth();
  const { data: coursesRaw } = useQuery(coursesQuery);
  const courses = Array.isArray(coursesRaw) ? coursesRaw : [];
  const target = courses.find((c) => c.slug === course);
  const targetIsFree = target ? target.is_free === true || isCourseFree(target.price_etb) : false;
  const targetPriceEtb = target ? resolveCoursePriceEtb(target.price_etb) : PRO_PRICE_ETB;

  if (user && hasFreeCourseAccess) {
    return (
      <PublicLayout>
        <section className="relative py-20 text-foreground">
          <div className="mx-auto max-w-3xl px-5 text-center sm:px-6">
            <p className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.2em] text-[#2ee59d]">
              <CheckCircle2 className="h-4 w-4" /> Free Creator Access Active
            </p>
            <h1 className="mt-4 text-4xl font-black text-white md:text-6xl">
              {target ? (
                <>
                  <span className="text-gold-gradient">{target.title}</span> is already unlocked
                </>
              ) : (
                "All courses are already unlocked"
              )}
            </h1>
            <p className="mt-5 text-lg text-[#cdd4f5]">
              Owner, Admin, and Instructor accounts automatically have full, unrestricted access to every course — including Pro lessons — with no payment required.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              {target ? (
                <Button asChild variant="hero" size="lg">
                  <Link to="/dashboard/learn/$slug" params={{ slug: target.slug }}>
                    <PlayCircle /> Watch {target.title}
                  </Link>
                </Button>
              ) : null}
              <Button asChild variant="emerald" size="lg">
                <Link to="/courses">Browse all courses</Link>
              </Button>
            </div>
          </div>
        </section>
      </PublicLayout>
    );
  }

  if (target && targetIsFree) {
    return (
      <PublicLayout>
        <section className="relative py-20 text-foreground">
          <div className="mx-auto max-w-3xl px-5 text-center sm:px-6">
            <p className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.2em] text-[#2ee59d]">
              <CheckCircle2 className="h-4 w-4" /> Free Course · ETB 0
            </p>
            <h1 className="mt-4 text-4xl font-black text-white md:text-6xl">
              <span className="text-gold-gradient">{target.title}</span> is free for students
            </h1>
            <p className="mt-5 text-lg text-[#cdd4f5]">
              No payment or approval is required. Every lesson in this course is unlocked for all registered student accounts.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              {user ? (
                <Button asChild variant="hero" size="lg">
                  <Link to="/dashboard/learn/$slug" params={{ slug: target.slug }}>
                    <PlayCircle /> Watch {target.title}
                  </Link>
                </Button>
              ) : (
                <Button asChild variant="hero" size="lg">
                  <Link to="/register">Sign up to watch free</Link>
                </Button>
              )}
              <Button asChild variant="emerald" size="lg">
                <Link to="/courses">Browse all courses</Link>
              </Button>
            </div>
          </div>
        </section>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout>
      <section className="relative py-16 text-foreground md:py-20">
        <div className="mx-auto max-w-3xl px-5 text-center sm:px-6">
          <p className="inline-flex animate-fade-up items-center gap-2 text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
            <Lock className="h-4 w-4 text-gold" /> Ezana Pro Access
          </p>
          <h1 className="mt-4 animate-fade-up text-4xl font-black text-white [animation-delay:80ms] md:text-6xl">
            Upgrade to unlock{" "}
            {target ? <span className="text-gold-gradient">{target.title}</span> : "the full course"}
          </h1>
          <p className="mt-4 animate-fade-up text-lg text-[#cdd4f5] [animation-delay:160ms] md:text-xl">
            You've used your {FREE_LESSON_LIMIT} free{" "}
            {FREE_LESSON_LIMIT === 1 ? "preview video" : "videos"}. Pay {formatETB(targetPriceEtb)} once to watch the rest of this course.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-8 px-5 sm:px-6 lg:grid-cols-2">
        <Reveal index={0}>
          <ProPlanCard priceEtb={targetPriceEtb}>
            <PayOnlineButton className="w-full" />
            <p className="mt-3 text-center text-sm text-[#aab2d8]">
              Or pay by bank, Telebirr or Bybit using the account details shown with the payment form.
            </p>
          </ProPlanCard>
        </Reveal>
        <Reveal index={1} className="cosmic-card rounded-[26px] p-7 md:p-9">
          <h2 className="text-3xl font-black text-white">Pay and unlock</h2>
          <p className="mt-2 text-base text-[#aab2d8]">
            Pay online or by transfer, then submit your transaction reference and receipt. Your payment shows as Pending until our team approves it.
          </p>
          <div className="mt-6">
            <PaymentAccounts priceEtb={targetPriceEtb} />
          </div>
          <h3 className="mt-8 text-2xl font-black text-white">Submit your payment</h3>
          <div className="mt-4">
            {user ? (
              <PaymentRequestForm defaultCourseSlug={course} />
            ) : (
              <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-6 text-center">
                <p className="text-base text-[#dfe5ff]">Create a free account or log in to upgrade.</p>
                <div className="mt-4 flex justify-center gap-2.5">
                  <Button asChild variant="hero" size="sm" className="h-10 rounded-full px-5">
                    <Link to="/register">Get started</Link>
                  </Button>
                  <Button asChild variant="outline" size="sm" className="h-10 rounded-full px-5">
                    <Link to="/login">Login</Link>
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Reveal>
      </section>

      {user && (
        <section className="mx-auto mt-8 max-w-6xl px-5 pb-12 sm:px-6 md:pb-4">
          <Reveal>
            <MyPaymentStatus userId={user.id} />
          </Reveal>
        </section>
      )}
      <MobileStickyCta
        to="/pro"
        ctaLabel="Unlock Pro"
        secondaryText={`${formatETB(targetPriceEtb)} one-time · Lifetime access`}
      />
    </PublicLayout>
  );
}
