import type { ReactNode } from "react";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";

export function CosmicSky() {
  return (
    <div className="cosmic-sky" aria-hidden="true">
      <i className="cosmic-stars" />
      <i className="cosmic-stars-alt" />
      <i className="cosmic-orb cosmic-orb-1" />
      <i className="cosmic-orb cosmic-orb-2" />
      <i className="cosmic-orb cosmic-orb-3" />
    </div>
  );
}

export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <CosmicSky />
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}

export function PageHero({ eyebrow, title, subtitle }: { eyebrow: string; title: ReactNode; subtitle?: string }) {
  return (
    <section className="relative overflow-hidden border-b border-white/10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-8 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(59,157,255,0.22),transparent_70%)] blur-2xl"
      />
      <div className="relative mx-auto max-w-6xl px-5 py-16 sm:px-6 md:py-22">
        <p className="animate-fade-up font-display text-sm font-extrabold uppercase tracking-[0.2em] text-[#27d7f0]">
          {eyebrow}
        </p>
        <h1 className="mt-3 max-w-3xl animate-fade-up text-4xl font-black leading-[1.15] [animation-delay:80ms] md:text-6xl">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-4 max-w-2xl animate-fade-up text-lg leading-relaxed text-[#cdd4f5] [animation-delay:160ms] md:text-xl">
            {subtitle}
          </p>
        )}
      </div>
      <div className="pattern-tibeb h-[3px] w-full opacity-85" />
    </section>
  );
}
