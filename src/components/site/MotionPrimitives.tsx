import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FREE_LESSON_LIMIT } from "@/lib/access";
import { cn } from "@/lib/utils";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isInViewport(el: Element, threshold = 0.94): boolean {
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight || document.documentElement.clientHeight || 800;
  return rect.top < vh * threshold;
}

type RevealProps = {
  children: ReactNode;
  index?: number;
  delayMs?: number;
  className?: string;
  as?: "div" | "section" | "li" | "article";
};

export function Reveal({
  children,
  index = 0,
  delayMs,
  className,
  as = "div",
}: RevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) {
      setVisible(true);
      return;
    }

    if (isInViewport(el, 0.95)) {
      setVisible(true);
      return;
    }

    setVisible(false);

    let done = false;
    const reveal = () => {
      if (done) return;
      done = true;
      setVisible(true);
    };

    const onCheck = () => {
      if (el && isInViewport(el, 0.92)) reveal();
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) reveal();
        },
        { threshold: 0.08, rootMargin: "0px 0px -6% 0px" },
      );
      io.observe(el);
    }

    window.addEventListener("scroll", onCheck, { passive: true });
    window.addEventListener("resize", onCheck, { passive: true });

    return () => {
      io?.disconnect();
      window.removeEventListener("scroll", onCheck);
      window.removeEventListener("resize", onCheck);
    };
  }, []);

  const stagger = delayMs ?? (index % 6) * 70;
  const style = { "--reveal-delay": `${stagger}ms` } as CSSProperties;
  const Tag = as;

  return (
    <Tag
      ref={ref as never}
      data-state={visible ? "visible" : "hidden"}
      style={style}
      className={cn("reveal-item", className)}
    >
      {children}
    </Tag>
  );
}

export function CountUpValue({
  value,
  suffix = "",
  durationMs = 1100,
  className,
}: {
  value: number;
  suffix?: string;
  durationMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [display, setDisplay] = useState<number>(value);
  const startedRef = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || value <= 0 || prefersReducedMotion()) {
      setDisplay(value);
      return;
    }

    let rafId = 0;
    const startCount = () => {
      if (startedRef.current) return;
      startedRef.current = true;
      const startTime = performance.now();
      const tick = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplay(Math.round(value * eased));
        if (progress < 1) {
          rafId = requestAnimationFrame(tick);
        }
      };
      rafId = requestAnimationFrame(tick);
    };

    if (isInViewport(el, 0.94)) {
      startCount();
      return () => cancelAnimationFrame(rafId);
    }

    const onCheck = () => {
      if (el && isInViewport(el, 0.92)) startCount();
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) startCount();
        },
        { threshold: 0.1 },
      );
      io.observe(el);
    }

    window.addEventListener("scroll", onCheck, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      io?.disconnect();
      window.removeEventListener("scroll", onCheck);
    };
  }, [durationMs, value]);

  return (
    <span ref={ref} className={cn("tabular-nums", className)}>
      {display.toLocaleString("en-US")}
      {suffix}
    </span>
  );
}

const STREAK_PHASES = [
  { range: [1, 10], label: "Days 1–10 · Core concepts & daily rhythm" },
  { range: [11, 20], label: "Days 11–20 · Guided practice & mini projects" },
  { range: [21, 30], label: "Days 21–30 · Portfolio projects & quizzes" },
] as const;

export function LearningStreakCard() {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [litCount, setLitCount] = useState(18);
  const [roadmapOn, setRoadmapOn] = useState(true);
  const [selectedDay, setSelectedDay] = useState<number>(30);
  const hasPlayedRef = useRef(false);

  const runSequence = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (prefersReducedMotion()) {
      setLitCount(30);
      setRoadmapOn(true);
      return;
    }

    setLitCount(0);
    setRoadmapOn(false);
    let step = 0;

    timerRef.current = setInterval(() => {
      step += 1;
      setLitCount(step);
      if (step >= 30) {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setRoadmapOn(true);
      }
    }, 55);
  }, []);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    const triggerOnce = () => {
      if (hasPlayedRef.current) return;
      hasPlayedRef.current = true;
      runSequence();
    };

    if (isInViewport(el, 0.92)) {
      triggerOnce();
      return () => {
        if (timerRef.current) clearInterval(timerRef.current);
      };
    }

    const onCheck = () => {
      if (el && isInViewport(el, 0.9)) triggerOnce();
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) triggerOnce();
        },
        { threshold: 0.2 },
      );
      io.observe(el);
    }

    window.addEventListener("scroll", onCheck, { passive: true });
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      io?.disconnect();
      window.removeEventListener("scroll", onCheck);
    };
  }, [runSequence]);

  const activePhase =
    STREAK_PHASES.find((p) => selectedDay >= p.range[0] && selectedDay <= p.range[1]) ??
    STREAK_PHASES[2];

  return (
    <div
      ref={cardRef}
      className="cosmic-card lift overflow-hidden rounded-[22px] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-black text-white">30-Day Learning Streak</h3>
          <p className="mt-0.5 text-sm font-medium text-[#aab2d8]">{activePhase.label}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-display text-base font-extrabold text-gold tabular-nums">
            Day {Math.min(30, Math.max(1, litCount))} → 30
          </span>
          <button
            type="button"
            onClick={runSequence}
            aria-label="Replay 30-day learning streak animation"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 text-xs font-bold text-[#cdd4f5] transition-colors hover:border-gold/50 hover:text-gold"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Replay
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-6 gap-2 sm:grid-cols-10">
        {Array.from({ length: 30 }, (_, idx) => {
          const day = idx + 1;
          const active = idx < litCount;
          const isSelected = selectedDay === day;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              aria-label={`Day ${day} milestone`}
              className={cn(
                "flex aspect-square cursor-pointer items-center justify-center rounded-xl font-display text-sm font-extrabold tabular-nums transition-all duration-300",
                active
                  ? "bg-[linear-gradient(140deg,#ffe58a,#ff9a00)] text-[#1a1200] shadow-[0_0_16px_rgba(255,180,40,0.5)] hover:scale-105"
                  : "border border-white/12 bg-white/[0.05] text-[#6f79a8] hover:border-white/30 hover:text-white",
                isSelected && "ring-2 ring-[#27d7f0] ring-offset-2 ring-offset-[#0b1130]",
              )}
            >
              {day}
            </button>
          );
        })}
      </div>

      <div className={cn("mt-5", roadmapOn && "roadmap-active")}>
        <div className="flex items-center justify-between gap-2">
          <p className="font-display text-base font-extrabold text-[#dfe5ff]">
            90-Day Mastery Roadmap
          </p>
          <span className="text-sm font-bold text-[#2ee59d]">
            {roadmapOn ? "Complete path" : "Building momentum…"}
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <span className="relative h-3 overflow-hidden rounded-full bg-white/[0.08]">
            <span className="roadmap-fill roadmap-fill-1 absolute inset-0 rounded-full bg-[linear-gradient(90deg,#3b9dff,#8f5bff)]" />
          </span>
          <span className="relative h-3 overflow-hidden rounded-full bg-white/[0.08]">
            <span className="roadmap-fill roadmap-fill-2 absolute inset-0 rounded-full bg-[linear-gradient(90deg,#8f5bff,#ff4fd0)]" />
          </span>
          <span className="relative h-3 overflow-hidden rounded-full bg-white/[0.08]">
            <span className="roadmap-fill roadmap-fill-3 absolute inset-0 rounded-full bg-[linear-gradient(90deg,#ff4fd0,#ffcb45)]" />
          </span>
        </div>
        <div className="mt-2 grid grid-cols-3 text-center font-display text-sm font-bold text-[#aab2d8]">
          <span>Day 30</span>
          <span>Day 60</span>
          <span>Day 90</span>
        </div>
      </div>
    </div>
  );
}

export function MobileStickyCta({
  to = "/register",
  ctaLabel = "Start free",
  secondaryText,
}: {
  to?: "/register" | "/pro" | "/courses";
  ctaLabel?: string;
  secondaryText?: string;
}) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      setShown(y > 220);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div
      data-shown={shown ? "true" : "false"}
      className="mobile-sticky-cta fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-gold/40 bg-[#050818]/92 px-4 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur-xl md:hidden print:hidden"
    >
      <div className="min-w-0">
        <p className="truncate font-display text-base font-black leading-tight text-white">
          Ezana Academy
        </p>
        <p className="truncate text-xs font-semibold text-[#aab2d8]">
          {secondaryText ??
            `${FREE_LESSON_LIMIT} free preview ${FREE_LESSON_LIMIT === 1 ? "video" : "videos"} · ETB 0 & Pro`}
        </p>
      </div>
      <Button asChild variant="hero" size="sm" className="h-9 shrink-0 rounded-full px-4 text-sm">
        <Link to={to}>
          {ctaLabel} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </Button>
    </div>
  );
}
