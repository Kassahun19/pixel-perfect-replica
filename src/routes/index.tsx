import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpenCheck,
  Check,
  Crown,
  GraduationCap,
  PlayCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { PublicLayout } from "@/components/site/PublicLayout";
import { CourseCard } from "@/components/site/CourseCard";
import { ProPlanCard } from "@/components/site/ProPlanCard";
import {
  CountUpValue,
  LearningStreakCard,
  MobileStickyCta,
  Reveal,
} from "@/components/site/MotionPrimitives";
import { Button } from "@/components/ui/button";
import { coursesQuery, statsQuery } from "@/lib/queries";
import { FREE_LESSON_LIMIT, formatETB } from "@/lib/access";
import { cn } from "@/lib/utils";
import hero from "@/assets/ezana-hero.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Ezana Academy — Premium online learning in Ethiopia" },
      {
        name: "description",
        content:
          "Learn web development, data science, design, maths, business and English online. Watch 1 video free as a preview in every course.",
      },
      { property: "og:title", content: "Ezana Academy — Premium online learning in Ethiopia" },
      {
        property: "og:description",
        content:
          "Practical online courses taught by experienced instructors. 1 free preview video in every course.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(coursesQuery),
      context.queryClient.ensureQueryData(statsQuery),
    ]),
  errorComponent: () => (
    <PublicLayout>
      <div role="alert" className="mx-auto max-w-6xl px-5 py-20">
        The homepage data couldn’t be loaded. Please try again.
      </div>
    </PublicLayout>
  ),
  notFoundComponent: () => (
    <PublicLayout>
      <div className="mx-auto max-w-6xl px-5 py-20">Page not found.</div>
    </PublicLayout>
  ),
  component: Home,
});

const MARQUEE_SUBJECTS = [
  { label: "Web Development", dotClass: "bg-[#2ee59d] shadow-[0_0_12px_#2ee59d]" },
  { label: "Data Science", dotClass: "bg-[#3b9dff] shadow-[0_0_12px_#3b9dff]" },
  { label: "UI/UX Design", dotClass: "bg-[#ff4fd0] shadow-[0_0_12px_#ff4fd0]" },
  { label: "Mathematics", dotClass: "bg-[#ffcb45] shadow-[0_0_12px_#ffcb45]" },
  { label: "Business & Finance", dotClass: "bg-[#27d7f0] shadow-[0_0_12px_#27d7f0]" },
  { label: "English Fluency", dotClass: "bg-[#8f5bff] shadow-[0_0_12px_#8f5bff]" },
  { label: "AI & Productivity", dotClass: "bg-[#ff9a5a] shadow-[0_0_12px_#ff9a5a]" },
] as const;

const FEATURES = [
  {
    icon: PlayCircle,
    title: "Learn by watching",
    text: "Short, focused HD video lessons you can watch anytime on phone, tablet, or desktop.",
    gradient: "bg-[linear-gradient(140deg,#3b9dff,#8f5bff)] shadow-[0_8px_20px_-4px_#3b9dff]",
  },
  {
    icon: GraduationCap,
    title: "Expert Ethiopian instructors",
    text: "Learn directly from practitioners teaching practical skills built for modern workplaces.",
    gradient: "bg-[linear-gradient(140deg,#27d7f0,#3b9dff)] shadow-[0_8px_20px_-4px_#27d7f0]",
  },
  {
    icon: ShieldCheck,
    title: "Track every lesson",
    text: "Mark completed lessons, follow structured roadmaps, and keep parents informed automatically.",
    gradient: "bg-[linear-gradient(140deg,#ffcb45,#ff9a00)] shadow-[0_8px_20px_-4px_#ff9a00]",
  },
  {
    icon: Award,
    title: "Career-ready certificates",
    text: "Build portfolio-ready projects and earn verifiable completion credentials on your dashboard.",
    gradient: "bg-[linear-gradient(140deg,#2ee59d,#27d7f0)] shadow-[0_8px_20px_-4px_#2ee59d]",
  },
] as const;

const PATH_TABS = [
  {
    id: "students",
    label: "Students",
    title: "Learn at your own pace with crystal-clear lessons",
    description:
      "Start with a free preview lesson in every course or join completely free courses (ETB 0). Unlock full premium courses once with zero recurring monthly subscriptions.",
    highlights: ["Free preview in every course", "Free & affordable ETB courses", "Completion certificates"],
    ctaLabel: "Explore student courses",
    to: "/courses" as const,
  },
  {
    id: "careers",
    label: "Career Switchers",
    title: "Turn structured study into real tech & business skills",
    description:
      "Master Web Development, Data Science, Design, and Digital Entrepreneurship through hands-on project walkthroughs tailored for local and remote opportunities.",
    highlights: ["Project-based curriculum", "Portfolio workflows", "Lifetime lesson access"],
    ctaLabel: "Browse career tracks",
    to: "/courses" as const,
  },
  {
    id: "parents",
    label: "Parents",
    title: "Follow your child's progress in real time",
    description:
      "Get dedicated visibility from your Parent Dashboard — see enrolled courses, lesson completion percentages, quiz results, and payment status in one place.",
    highlights: ["Live progress tracking", "Linked family view", "Transparent fee history"],
    ctaLabel: "Create a family account",
    to: "/register" as const,
  },
  {
    id: "instructors",
    label: "Instructors",
    title: "Publish structured courses and reach learners nationwide",
    description:
      "Organize video curricula, upload course resources, manage quizzes and certificates, and choose Free or custom ETB pricing right from your workspace.",
    highlights: ["Course & video manager", "Flexible pricing control", "Learner analytics"],
    ctaLabel: "Contact academy team",
    to: "/contact" as const,
  },
] as const;

const ACADEMY_TOOLS = [
  {
    icon: PlayCircle,
    title: "HD Video Player",
    gradient: "bg-[linear-gradient(140deg,#3b9dff,#8f5bff)] shadow-[0_8px_20px_-4px_#3b9dff]",
  },
  {
    icon: Search,
    title: "Syllabus Search",
    gradient: "bg-[linear-gradient(140deg,#8f5bff,#ff4fd0)] shadow-[0_8px_20px_-4px_#8f5bff]",
  },
  {
    icon: BarChart3,
    title: "Progress Tracker",
    gradient: "bg-[linear-gradient(140deg,#ffcb45,#ff9a00)] shadow-[0_8px_20px_-4px_#ff9a00]",
  },
  {
    icon: Award,
    title: "Certificates",
    gradient: "bg-[linear-gradient(140deg,#2ee59d,#27d7f0)] shadow-[0_8px_20px_-4px_#2ee59d]",
  },
] as const;

const WHO_ITEMS = [
  "University & high school students building strong foundations",
  "Self-taught learners starting tech & coding from zero",
  "Freelancers & remote job seekers leveling up their skills",
  "Working professionals upgrading business & data fluency",
  "Parents guiding and monitoring their children's learning",
  "Creators & small business owners growing digital skills",
] as const;

const TESTIMONIALS = [
  { name: "Hanna T.", role: "Web developer, Addis Ababa", text: "The web course got me my first freelance client in two months." },
  { name: "Dawit M.", role: "Grade 12 student", text: "Maths finally makes sense. The lessons are clear and short." },
  { name: "Selam G.", role: "Startup founder", text: "Practical, local and affordable. Exactly what I needed." },
  { name: "Yonas K.", role: "Data analyst", text: "The data science course is world-class, at a price I could afford." },
  { name: "Meron A.", role: "Parent", text: "I can see my daughter's progress from my own dashboard." },
] as const;

const FAQS = [
  {
    q: "Can I watch lessons before paying?",
    a: `Yes. Every paid course includes ${FREE_LESSON_LIMIT} free preview ${FREE_LESSON_LIMIT === 1 ? "video" : "videos"}, and Free courses (ETB 0) unlock completely as soon as you create a student account.`,
  },
  {
    q: "How do I pay for Ezana Pro courses?",
    a: "You can pay securely online via Ye-Buna or transfer using Telebirr, CBE, Awash, Abyssinia, or Bybit and upload your transaction reference for fast approval.",
  },
  {
    q: "Is Ezana Pro a monthly subscription?",
    a: "No. Every course purchase is a one-time payment with lifetime access to all lessons and future updates in that course.",
  },
  {
    q: "Can parents monitor student progress?",
    a: "Yes. Parents get a dedicated dashboard showing enrolled courses, lesson completions, grades, and payment statuses.",
  },
  {
    q: "Who can I contact if I have questions?",
    a: "Reach our support team anytime via the Contact page or by calling +251915508167.",
  },
] as const;

function Home() {
  const { data: coursesRaw } = useSuspenseQuery(coursesQuery);
  const courses = Array.isArray(coursesRaw) ? coursesRaw : [];
  const { data: stats } = useSuspenseQuery(statsQuery);
  const [activePath, setActivePath] = useState<(typeof PATH_TABS)[number]["id"]>("students");

  const ratingLabel = stats.rating === null ? "—" : `${stats.rating.toFixed(1)}★`;
  const currentTab = PATH_TABS.find((t) => t.id === activePath) ?? PATH_TABS[0];

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="relative overflow-hidden py-10 md:py-16">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 sm:px-6 lg:grid-cols-[1.08fr_0.92fr] lg:gap-12">
          <div>
            <p className="animate-fade-up inline-flex items-center gap-2 text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
              <Sparkles className="h-4 w-4 text-gold" />
              Ethiopia's practical academy
            </p>
            <h1 className="mt-4 animate-fade-up text-[clamp(40px,7.2vw,68px)] font-black leading-[1.08] [animation-delay:80ms]">
              <span className="text-gold-gradient">Unlock Your Potential.</span>
            </h1>
            <p className="mt-5 max-w-xl animate-fade-up text-lg leading-relaxed text-[#cdd4f5] [animation-delay:160ms] md:text-[21px]">
              Build real skills in{" "}
              <strong className="font-bold text-white">
                web development, data science, design, maths, business and English
              </strong>
              , taught by instructors who know what works here.
            </p>

            <div className="mt-8 flex animate-fade-up flex-wrap items-center gap-3.5 [animation-delay:240ms]">
              <Button asChild variant="hero" size="xl" className="w-full sm:w-auto sm:min-w-[260px]">
                <Link to="/register">
                  Start learning free <ArrowRight />
                </Link>
              </Button>
              <Button asChild variant="outlineLight" size="xl" className="w-full sm:w-auto">
                <Link to="/courses">Browse courses</Link>
              </Button>
            </div>

            <div className="mt-5 flex animate-fade-up flex-wrap gap-x-5 gap-y-2 text-[15px] text-[#aab2d8] [animation-delay:300ms] sm:text-base">
              {[
                `${FREE_LESSON_LIMIT} free preview ${FREE_LESSON_LIMIT === 1 ? "video" : "videos"}`,
                "Free & custom-priced courses",
                "Lifetime course access",
              ].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <Check className="h-4 w-4 shrink-0 text-[#2ee59d]" aria-hidden="true" />
                  {item}
                </span>
              ))}
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[490px] animate-fade-up [animation-delay:200ms]">
            <div className="cosmic-halo" aria-hidden="true" />
            <div className="relative aspect-square w-full">
              <img
                src={hero}
                alt="Ethiopian students learning online at Ezana Academy"
                className="hero-media-mask animate-float h-full w-full rounded-[28px] object-cover"
              />
              <div className="animate-hang-1 absolute bottom-5 left-2 z-10 rounded-[14px] border border-[rgba(160,180,255,0.45)] bg-[#0c1234]/88 px-3 py-2 text-white shadow-[0_12px_26px_rgba(0,0,0,0.45)] backdrop-blur-md sm:bottom-6 sm:left-0 sm:px-3.5 sm:py-2.5">
                <span className="block font-display text-lg font-black leading-none text-[#27d7f0] tabular-nums sm:text-xl">
                  <CountUpValue value={stats.learnersCount} />
                </span>
                <span className="mt-0.5 block text-[11px] font-bold text-[#cdd4f5] sm:text-xs">
                  Active Learners
                </span>
              </div>
              <div className="animate-hang-2 absolute -right-1 -top-2 z-10 rounded-[14px] border border-[rgba(255,203,69,0.5)] bg-[#0c1234]/90 px-3 py-2 text-white shadow-[0_12px_26px_rgba(0,0,0,0.45)] backdrop-blur-md sm:-right-2 sm:px-3.5 sm:py-2.5">
                <span className="block font-display text-lg font-black leading-none text-gold tabular-nums sm:text-xl">
                  {formatETB()}
                </span>
                <span className="mt-0.5 block text-[11px] font-bold text-[#cdd4f5] sm:text-xs">
                  Ezana Pro
                </span>
              </div>
              <div className="animate-hang-3 absolute bottom-2 right-2 z-10 rounded-[14px] border border-[rgba(46,229,157,0.45)] bg-[#0c1234]/88 px-3 py-2 text-white shadow-[0_12px_26px_rgba(0,0,0,0.45)] backdrop-blur-md sm:right-0 sm:px-3.5 sm:py-2.5">
                <span className="block font-display text-lg font-black leading-none text-[#2ee59d] tabular-nums sm:text-xl">
                  {FREE_LESSON_LIMIT} Free
                </span>
                <span className="mt-0.5 block text-[11px] font-bold text-[#cdd4f5] sm:text-xs">
                  Preview in every course
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Marquee Ribbon */}
      <div className="cosmic-marquee-mask my-4 overflow-hidden border-y border-white/12 bg-white/[0.03]">
        <ul className="flex w-max animate-marquee gap-3 py-3.5 hover:[animation-play-state:paused]">
          {[...MARQUEE_SUBJECTS, ...MARQUEE_SUBJECTS, ...MARQUEE_SUBJECTS].map((item, idx) => (
            <li
              key={`${item.label}-${idx}`}
              className="inline-flex items-center gap-2.5 whitespace-nowrap rounded-xl border border-white/12 bg-white/[0.06] px-4 py-2 font-display text-[15px] font-extrabold text-white"
            >
              <span className={cn("h-2.5 w-2.5 rounded-full", item.dotClass)} />
              {item.label}
            </li>
          ))}
        </ul>
      </div>

      {/* Stats + Promise Box */}
      <section className="mx-auto max-w-6xl px-5 pt-14 sm:px-6 md:pt-18">
        <Reveal>
          <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
            Inside Ezana Academy
          </p>
          <h2 className="mt-2.5 text-[clamp(30px,5.2vw,44px)] font-black text-white">
            Everything you need in <span className="text-gold-gradient">one platform</span>
          </h2>
          <p className="mt-2.5 max-w-2xl text-lg text-[#aab2d8]">
            Structured video lessons, verifiable progress tracking, and affordable access built for Ethiopian learners and families.
          </p>
        </Reveal>

        <div className="mt-6 grid gap-3.5 sm:grid-cols-3">
          <Reveal index={0} className="cosmic-card lift relative overflow-hidden rounded-[22px] p-6">
            <div className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,#3b9dff,#8f5bff)]" />
            <b
              className="block font-display text-[clamp(38px,5vw,54px)] font-black leading-none text-transparent tabular-nums"
              style={{
                backgroundImage: "linear-gradient(120deg, #3b9dff, #8f5bff)",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
              }}
            >
              <CountUpValue value={stats.learnersCount} />
            </b>
            <span className="mt-2.5 block text-base font-bold text-[#dfe5ff]">Registered learners</span>
          </Reveal>
          <Reveal index={1} className="cosmic-card lift relative overflow-hidden rounded-[22px] p-6">
            <div className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,#ffcb45,#ff9a00)]" />
            <b className="block font-display text-[clamp(38px,5vw,54px)] font-black leading-none text-gold-gradient tabular-nums">
              <CountUpValue value={stats.coursesCount} />
            </b>
            <span className="mt-2.5 block text-base font-bold text-[#dfe5ff]">Published courses</span>
          </Reveal>
          <Reveal index={2} className="cosmic-card lift relative overflow-hidden rounded-[22px] p-6">
            <div className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,#2ee59d,#27d7f0)]" />
            <b
              title={stats.rating === null ? "No learner ratings recorded yet" : undefined}
              className="block font-display text-[clamp(38px,5vw,54px)] font-black leading-none text-transparent tabular-nums"
              style={{
                backgroundImage: "linear-gradient(120deg, #2ee59d, #27d7f0)",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
              }}
            >
              {ratingLabel}
            </b>
            <span className="mt-2.5 block text-base font-bold text-[#dfe5ff]">Learner rating</span>
          </Reveal>
        </div>

        <Reveal index={1} className="cosmic-honest lift mt-6 rounded-[22px] p-6 md:p-8">
          <h3 className="text-[clamp(24px,4vw,30px)] font-black text-white">
            Real skills, not <span className="text-gold-gradient">empty promises.</span>
          </h3>
          <p className="mt-2.5 max-w-2xl text-base leading-relaxed text-[#e4e8ff] md:text-lg">
            Every Ezana Academy course is built around hands-on instruction, clear steps, and measurable progress from day one.
          </p>
          <ol className="mt-5 grid gap-3 md:grid-cols-3">
            {[
              { step: "1", title: "Watch focused lessons", sub: "Clear video tutorials at your pace" },
              { step: "2", title: "Practice real skills", sub: "Guided workflows & projects" },
              { step: "3", title: "Turn skill into career", sub: "Track mastery & earn certificates" },
            ].map((item, idx) => (
              <Reveal
                key={item.step}
                as="li"
                index={idx}
                className="flex items-center gap-3.5 rounded-2xl border border-white/12 bg-[#050818]/60 p-4 transition-colors hover:border-gold/40"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(140deg,#ffe58a,#ff9a00)] font-display text-lg font-black text-[#0b0f2a] shadow-[0_6px_16px_rgba(255,170,0,0.3)]">
                  {item.step}
                </span>
                <div>
                  <p className="text-base font-bold text-white">{item.title}</p>
                  <p className="text-sm text-[#aab2d8]">{item.sub}</p>
                </div>
              </Reveal>
            ))}
          </ol>
        </Reveal>
      </section>

      {/* What you get / Features */}
      <section className="mx-auto max-w-6xl px-5 pt-16 sm:px-6 md:pt-20">
        <Reveal>
          <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
            Why Ezana
          </p>
          <h2 className="mt-2.5 text-[clamp(30px,5.2vw,44px)] font-black text-white">
            A better way to learn, <span className="text-neon-gradient">built for Ethiopia</span>
          </h2>
        </Reveal>
        <div className="mt-6 grid gap-3.5 md:grid-cols-2">
          {FEATURES.map((f, i) => (
            <Reveal
              key={f.title}
              index={i}
              className="cosmic-card lift group flex items-start gap-4 rounded-[20px] p-5 md:p-6"
            >
              <span
                className={cn(
                  "flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] text-white transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3",
                  f.gradient,
                )}
              >
                <f.icon className="h-6 w-6" />
              </span>
              <div>
                <h3 className="text-xl font-black text-white">{f.title}</h3>
                <p className="mt-1.5 text-base leading-relaxed text-[#aab2d8]">{f.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Interactive Path Tabs */}
      <section className="mx-auto max-w-6xl px-5 pt-16 sm:px-6 md:pt-20">
        <Reveal>
          <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
            Choose your path
          </p>
          <h2 className="mt-2.5 text-[clamp(30px,5.2vw,44px)] font-black text-white">
            Built for <span className="text-gold-gradient">your goals</span>
          </h2>
          <p className="mt-2.5 max-w-2xl text-lg text-[#aab2d8]">
            Select your role to see how Ezana Academy supports your journey.
          </p>
        </Reveal>

        <div role="tablist" aria-label="Learning tracks" className="mt-5 flex flex-wrap gap-2.5">
          {PATH_TABS.map((tab) => {
            const active = tab.id === activePath;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActivePath(tab.id)}
                className={cn(
                  "cursor-pointer whitespace-nowrap rounded-full px-5 py-3 text-base font-extrabold transition-all duration-300",
                  active
                    ? "bg-emerald-gradient -translate-y-0.5 text-white shadow-[0_8px_24px_rgba(80,120,255,0.45)]"
                    : "border border-white/15 bg-white/[0.06] text-[#dbe2ff] hover:-translate-y-0.5 hover:border-white/30 hover:text-white",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <Reveal className="mt-4">
          <div
            key={currentTab.id}
            className="cosmic-card tab-panel-enter rounded-[22px] border-[rgba(120,150,255,0.4)] p-6 md:p-8"
          >
            <h3 className="text-[clamp(24px,4vw,30px)] font-black text-white">{currentTab.title}</h3>
            <p className="mt-3 max-w-2xl text-lg text-[#d6dcfa]">{currentTab.description}</p>
            <ul className="mt-5 flex flex-wrap gap-2.5">
              {currentTab.highlights.map((h) => (
                <li
                  key={h}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#3b9dff]/40 bg-[#3b9dff]/15 px-3.5 py-2 text-[15px] font-bold text-[#d7ecff]"
                >
                  <Check className="h-4 w-4 text-[#2ee59d]" />
                  {h}
                </li>
              ))}
            </ul>
            <div className="mt-6">
              <Button asChild variant="emerald" size="lg">
                <Link to={currentTab.to}>
                  {currentTab.ctaLabel} <ArrowRight />
                </Link>
              </Button>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Popular Courses */}
      <section className="mx-auto max-w-6xl px-5 pt-16 sm:px-6 md:pt-20">
        <Reveal className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
              Popular courses
            </p>
            <h2 className="mt-2.5 text-[clamp(30px,5.2vw,44px)] font-black text-white">
              Start with a <span className="text-gold-gradient">free lesson</span> today
            </h2>
          </div>
          <Button asChild variant="outlineLight" size="lg">
            <Link to="/courses">
              View all courses <ArrowRight />
            </Link>
          </Button>
        </Reveal>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {courses.slice(0, 6).map((c, i) => (
            <CourseCard key={c.id} course={c} index={i} />
          ))}
        </div>
      </section>

      {/* 30 -> 90 Day Consistency & 4 Academy Tools */}
      <section className="mx-auto max-w-6xl px-5 pt-16 sm:px-6 md:pt-20">
        <div className="grid items-start gap-8 lg:grid-cols-2">
          <Reveal>
            <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
              30 → 90 days
            </p>
            <h2 className="mt-2.5 text-[clamp(30px,5.2vw,44px)] font-black text-white">
              Start in <span className="text-gold-gradient">30 days</span>, master in{" "}
              <span className="text-neon-gradient">90 days</span>
            </h2>
            <p className="mt-3 text-lg text-[#aab2d8]">
              Consistent daily lessons compound fast. Track your completed lessons step-by-step and celebrate every milestone.
            </p>
          </Reveal>

          <Reveal index={1}>
            <LearningStreakCard />
          </Reveal>
        </div>

        <div className="mt-10 grid grid-cols-2 gap-3.5 md:grid-cols-4">
          {ACADEMY_TOOLS.map((tool, i) => (
            <Reveal
              key={tool.title}
              index={i}
              className="cosmic-card lift group rounded-[20px] p-5"
            >
              <span
                className={cn(
                  "flex h-11 w-11 items-center justify-center rounded-[13px] text-white transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3",
                  tool.gradient,
                )}
              >
                <tool.icon className="h-5 w-5" />
              </span>
              <b className="mt-3.5 block font-display text-lg font-black text-white">
                {tool.title}
              </b>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Who it's for */}
      <section className="mx-auto max-w-6xl px-5 pt-16 sm:px-6 md:pt-20">
        <Reveal>
          <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
            Who it's for
          </p>
          <h2 className="mt-2.5 text-[clamp(30px,5.2vw,44px)] font-black text-white">
            Who is <span className="text-neon-gradient">Ezana Academy</span> for?
          </h2>
        </Reveal>
        <ul className="mt-6 grid gap-3 md:grid-cols-2">
          {WHO_ITEMS.map((item, i) => (
            <Reveal
              key={item}
              as="li"
              index={i}
              className="flex items-center gap-3.5 rounded-2xl border border-white/12 bg-white/[0.055] px-4 py-4 font-semibold text-white transition-all duration-300 hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[0.08]"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#2ee59d] text-[#052a1c] shadow-[0_0_14px_rgba(46,229,157,0.45)]">
                <Check className="h-4 w-4 stroke-[3]" />
              </span>
              <span className="text-base sm:text-lg">{item}</span>
            </Reveal>
          ))}
        </ul>
      </section>

      {/* Spotlight Pro Card + 3-step How It Works */}
      <section className="mx-auto max-w-6xl px-5 pt-16 sm:px-6 md:pt-20">
        <Reveal className="mx-auto max-w-[560px]">
          <ProPlanCard>
            <Button asChild variant="hero" size="xl" className="w-full">
              <Link to="/pro">
                <Crown /> Unlock full course <ArrowRight />
              </Link>
            </Button>
          </ProPlanCard>
        </Reveal>

        <div className="mt-16">
          <Reveal>
            <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
              How it works
            </p>
            <h2 className="mt-2.5 text-[clamp(30px,5.2vw,44px)] font-black text-white">
              Start learning in <span className="text-gold-gradient">three simple steps</span>
            </h2>
          </Reveal>
          <ol className="mt-6 grid gap-3.5 md:grid-cols-3">
            {[
              {
                icon: Users,
                t: "Create a free account",
                d: "Sign up in under a minute to save your courses and progress.",
              },
              {
                icon: BookOpenCheck,
                t: `Watch ${FREE_LESSON_LIMIT} free preview ${FREE_LESSON_LIMIT === 1 ? "video" : "videos"}`,
                d: "Try any paid course free, or stream Free (ETB 0) courses completely.",
              },
              {
                icon: Crown,
                t: `Unlock via Ye-Buna or Telebirr`,
                d: `Pay once per paid course (from ${formatETB()}) for permanent full access.`,
              },
            ].map((s, i) => (
              <Reveal
                key={s.t}
                as="li"
                index={i}
                className="lift relative rounded-[18px] border border-white/12 bg-white/[0.055] py-5 pl-[70px] pr-5"
              >
                <span className="absolute left-4 top-5 flex h-10 w-10 items-center justify-center rounded-xl bg-[linear-gradient(140deg,#3b9dff,#8f5bff)] font-display text-lg font-black text-white shadow-[0_6px_16px_rgba(59,157,255,0.35)]">
                  {i + 1}
                </span>
                <b className="flex items-center gap-2 font-display text-xl font-black text-white">
                  <s.icon className="h-4 w-4 text-gold" />
                  {s.t}
                </b>
                <p className="mt-1.5 text-base text-[#aab2d8]">{s.d}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* Testimonials Marquee */}
      <section className="mt-16 overflow-hidden border-y border-white/10 bg-white/[0.025] py-16">
        <Reveal>
          <h2 className="px-5 text-center text-[clamp(28px,5vw,40px)] font-black text-white">
            Loved by learners <span className="text-gold-gradient">across Ethiopia</span>
          </h2>
        </Reveal>
        <div className="cosmic-marquee-mask relative mt-10">
          <div className="flex w-max animate-marquee gap-5 hover:[animation-play-state:paused]">
            {[...TESTIMONIALS, ...TESTIMONIALS].map((t, i) => (
              <figure
                key={`${t.name}-${i}`}
                className="cosmic-card lift w-80 shrink-0 rounded-[20px] p-6"
              >
                <blockquote className="text-base leading-relaxed text-[#dfe5ff]">"{t.text}"</blockquote>
                <figcaption className="mt-4">
                  <p className="text-base font-bold text-gold">{t.name}</p>
                  <p className="text-sm text-[#aab2d8]">{t.role}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ & Final Glow CTA */}
      <section className="mx-auto max-w-6xl px-5 pb-16 pt-16 sm:px-6 md:pb-6 md:pt-20">
        <Reveal>
          <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
            FAQ
          </p>
          <h2 className="mt-2.5 text-[clamp(30px,5.2vw,44px)] font-black text-white">
            Common questions
          </h2>
        </Reveal>
        <div className="mt-5 grid gap-2.5">
          {FAQS.map((item, i) => (
            <Reveal key={item.q} index={i}>
              <details className="group overflow-hidden rounded-2xl border border-white/12 bg-white/[0.055] transition-colors hover:border-white/25 open:border-gold/40 open:bg-white/[0.075]">
                <summary className="relative cursor-pointer list-none py-4 pl-4 pr-12 text-lg font-bold text-white [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span
                    aria-hidden="true"
                    className="absolute right-4 top-1/2 -translate-y-1/2 font-display text-2xl font-bold text-gold transition-transform duration-300 group-open:hidden"
                  >
                    +
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute right-4 top-1/2 hidden -translate-y-1/2 font-display text-2xl font-bold text-gold group-open:inline"
                  >
                    –
                  </span>
                </summary>
                <p className="faq-answer px-4 pb-4 text-base leading-relaxed text-[#d2d8f5]">{item.a}</p>
              </details>
            </Reveal>
          ))}
        </div>

        <Reveal className="cosmic-final lift mt-12 rounded-[28px] px-6 py-10 text-center md:px-10 md:py-12">
          <h2 className="mx-auto max-w-2xl text-[clamp(28px,5.2vw,42px)] font-black text-white">
            Your next career skill starts with <span className="text-gold-gradient">one lesson today.</span>
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-lg text-[#d2d8f5]">
            Join Ezana Academy free and stream your first preview lessons or free courses right away.
          </p>
          <div className="mt-7 flex justify-center">
            <Button asChild variant="hero" size="xl" className="w-full max-w-[380px]">
              <Link to="/register">
                Get started free <ArrowRight />
              </Link>
            </Button>
          </div>
        </Reveal>
      </section>

      <MobileStickyCta to="/register" ctaLabel="Start free" />
    </PublicLayout>
  );
}
