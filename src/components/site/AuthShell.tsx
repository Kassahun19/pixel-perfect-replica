import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { CosmicSky } from "./PublicLayout";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";
import hero from "@/assets/ezana-hero.jpg.asset.json";

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <CosmicSky />
      <SiteHeader />
      <div className="grid flex-1 lg:min-h-[calc(100vh-4rem)] lg:grid-cols-2">
        <div className="relative hidden overflow-hidden border-r border-white/10 lg:block">
          <img
            src={hero.url}
            alt=""
            className="absolute inset-0 h-full w-full object-cover opacity-30 mix-blend-luminosity"
          />
          <div className="cosmic-halo opacity-40" aria-hidden="true" />
          <div className="relative flex h-full flex-col justify-between p-12 text-foreground">
            <Link
              to="/"
              className="inline-flex w-fit items-center gap-2 text-base font-bold text-[#cdd4f5] transition-colors hover:text-gold"
            >
              <ArrowLeft className="h-4 w-4" /> Back to home
            </Link>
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
        <div className="flex items-center justify-center px-5 py-10 sm:px-8 sm:py-12">
          <div className="cosmic-card w-full max-w-md animate-fade-up rounded-[26px] p-7 sm:p-9">
            <Link
              to="/"
              className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-[#27d7f0] transition-colors hover:text-gold lg:hidden"
            >
              <ArrowLeft className="h-4 w-4" /> Back to home
            </Link>
            <h1 className="text-3xl font-black text-white sm:text-4xl">{title}</h1>
            <p className="mt-2 text-base text-[#aab2d8]">{subtitle}</p>
            <div className="mt-7">{children}</div>
          </div>
        </div>
      </div>
      <SiteFooter className="mt-0" />
    </div>
  );
}
