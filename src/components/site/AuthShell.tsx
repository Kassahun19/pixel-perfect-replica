import type { ReactNode } from "react";
import { Logo } from "./Logo";
import { CosmicSky } from "./PublicLayout";
import hero from "@/assets/ezana-hero.jpg.asset.json";

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="relative grid min-h-screen lg:grid-cols-2">
      <CosmicSky />
      <div className="relative hidden overflow-hidden border-r border-white/10 lg:block">
        <img
          src={hero.url}
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-30 mix-blend-luminosity"
        />
        <div className="cosmic-halo opacity-40" aria-hidden="true" />
        <div className="relative flex h-full flex-col justify-between p-12 text-foreground">
          <Logo />
          <div>
            <p className="font-display text-5xl font-black leading-tight text-white">
              "Knowledge is the light <span className="text-gold-gradient">that never fades.</span>"
            </p>
            <p className="mt-4 text-lg text-[#cdd4f5]">
              Join learners across Ethiopia growing with Ezana Academy.
            </p>
          </div>
          <div className="pattern-tibeb h-1.5 w-40 rounded-full" />
        </div>
      </div>
      <div className="flex items-center justify-center px-5 py-12 sm:px-8">
        <div className="cosmic-card w-full max-w-md animate-fade-up rounded-[26px] p-7 sm:p-9">
          <div className="mb-6 lg:hidden"><Logo /></div>
          <h1 className="text-3xl font-black text-white sm:text-4xl">{title}</h1>
          <p className="mt-2 text-base text-[#aab2d8]">{subtitle}</p>
          <div className="mt-7">{children}</div>
        </div>
      </div>
    </div>
  );
}
