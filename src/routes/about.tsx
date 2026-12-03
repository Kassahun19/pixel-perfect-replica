import { createFileRoute, Link } from "@tanstack/react-router";
import { Compass, Eye, Heart, Lightbulb, Target, Users } from "lucide-react";
import { PageHero, PublicLayout } from "@/components/site/PublicLayout";
import { Reveal } from "@/components/site/MotionPrimitives";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import hero from "@/assets/ezana-hero.jpg.asset.json";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About Ezana Academy — Our story and mission" },
      {
        name: "description",
        content:
          "Ezana Academy is named after King Ezana of Aksum. Learn about our mission to make world-class learning accessible across Ethiopia.",
      },
      { property: "og:title", content: "About Ezana Academy" },
      {
        property: "og:description",
        content: "Our mission: world-class, practical learning for every Ethiopian learner.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: About,
});

const VALUES = [
  {
    icon: Heart,
    t: "Learner first",
    d: "Every lesson is designed around what helps you learn and grow.",
    gradient: "bg-[linear-gradient(140deg,#ff4fd0,#ff9a00)] shadow-[0_8px_20px_-4px_#ff4fd0]",
  },
  {
    icon: Lightbulb,
    t: "Practical",
    d: "We teach skills you can use at work, in school and in business tomorrow.",
    gradient: "bg-[linear-gradient(140deg,#ffcb45,#ff9a00)] shadow-[0_8px_20px_-4px_#ff9a00]",
  },
  {
    icon: Users,
    t: "Community",
    d: "Students, parents and instructors learning and growing together.",
    gradient: "bg-[linear-gradient(140deg,#3b9dff,#8f5bff)] shadow-[0_8px_20px_-4px_#3b9dff]",
  },
  {
    icon: Compass,
    t: "Rooted in Ethiopia",
    d: "Local examples, local context, global standards.",
    gradient: "bg-[linear-gradient(140deg,#2ee59d,#27d7f0)] shadow-[0_8px_20px_-4px_#2ee59d]",
  },
] as const;

function About() {
  return (
    <PublicLayout>
      <PageHero
        eyebrow="About us"
        title={
          <>
            Inspired by a king who opened Ethiopia{" "}
            <span className="text-gold-gradient">to the world.</span>
          </>
        }
        subtitle="Ezana Academy is named after King Ezana of Aksum, a ruler remembered for knowledge, trade and openness. We carry that spirit into modern learning."
      />
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 sm:px-6 lg:grid-cols-2">
        <Reveal className="relative">
          <div className="cosmic-halo" aria-hidden="true" />
          <img
            src={hero.url}
            alt="Learners at Ezana Academy"
            className="animate-float relative aspect-[4/3] w-full rounded-[26px] border border-white/15 object-cover shadow-elegant"
          />
        </Reveal>
        <Reveal index={1}>
          <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
            Our story
          </p>
          <h2 className="mt-2.5 text-3xl font-black text-white md:text-4xl">
            Quality education, within <span className="text-gold-gradient">everyone's reach</span>
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-[#cdd4f5]">
            Ezana Academy started with a simple belief: talent is everywhere in Ethiopia, but
            opportunity is not. We bring together experienced instructors and modern technology so any
            learner, in Addis Ababa, Bahir Dar, Mekelle or Hawassa, can build the skills they need.
          </p>
          <p className="mt-4 text-lg leading-relaxed text-[#aab2d8]">
            Students learn at their own pace, parents follow their children's progress, and instructors
            reach thousands of learners. All of it happens in one platform.
          </p>
        </Reveal>
      </section>

      <section className="border-y border-white/10 bg-white/[0.025] py-20">
        <div className="mx-auto grid max-w-6xl gap-6 px-5 sm:px-6 md:grid-cols-2">
          <Reveal index={0} className="cosmic-card lift rounded-[24px] p-8 md:p-10">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[linear-gradient(140deg,#3b9dff,#8f5bff)] text-white shadow-[0_8px_20px_-4px_#3b9dff]">
              <Target className="h-6 w-6" />
            </span>
            <h3 className="mt-5 text-3xl font-black text-white">Our mission</h3>
            <p className="mt-3 text-lg leading-relaxed text-[#cdd4f5]">
              To give every Ethiopian learner affordable access to practical, world-class education that changes lives.
            </p>
          </Reveal>
          <Reveal index={1} className="cosmic-honest lift rounded-[24px] p-8 md:p-10">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[linear-gradient(140deg,#ffe58a,#ff9a00)] text-[#1a1200] shadow-[0_6px_16px_rgba(255,170,0,0.3)]">
              <Eye className="h-6 w-6" />
            </span>
            <h3 className="mt-5 text-3xl font-black text-white">Our vision</h3>
            <p className="mt-3 text-lg leading-relaxed text-[#e4e8ff]">
              To be Africa's most trusted online academy, producing a generation of skilled, confident creators and leaders.
            </p>
          </Reveal>
        </div>

        <div className="mx-auto mt-16 max-w-6xl px-5 sm:px-6">
          <Reveal>
            <h2 className="text-center text-3xl font-black text-white md:text-4xl">
              What we <span className="text-neon-gradient">stand for</span>
            </h2>
          </Reveal>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {VALUES.map((v, i) => (
              <Reveal key={v.t} index={i} className="cosmic-card lift group rounded-[20px] p-6">
                <span
                  className={cn(
                    "flex h-12 w-12 items-center justify-center rounded-[14px] text-white transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3",
                    v.gradient,
                  )}
                >
                  <v.icon className="h-6 w-6" />
                </span>
                <h3 className="mt-5 text-2xl font-black text-white">{v.t}</h3>
                <p className="mt-2 text-base leading-relaxed text-[#aab2d8]">{v.d}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 pt-16 sm:px-6">
        <Reveal className="cosmic-final lift rounded-[28px] px-6 py-12 text-center">
          <h2 className="text-3xl font-black text-white md:text-4xl">Ready to learn with us?</h2>
          <p className="mt-3 text-lg text-[#d2d8f5]">Create a free account and start watching lessons today.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Button asChild variant="hero" size="xl">
              <Link to="/register">Get started</Link>
            </Button>
            <Button asChild variant="outlineLight" size="xl">
              <Link to="/courses">See courses</Link>
            </Button>
          </div>
        </Reveal>
      </section>
    </PublicLayout>
  );
}
