import { Check, Crown } from "lucide-react";
import { PRO_PRICE_ETB, formatETB } from "@/lib/access";
import type { ReactNode } from "react";

export const PRO_BENEFITS = [
  "Every tutorial video in the course, unlocked",
  "Lifetime access with no monthly fees",
  "Track your progress lesson by lesson",
  "Learn on phone, tablet or computer",
  "Course completion record on your dashboard",
  "Priority support from our team",
];

export function ProPlanCard({
  priceEtb = PRO_PRICE_ETB,
  children,
}: {
  priceEtb?: number;
  children?: ReactNode;
}) {
  return (
    <div className="cosmic-price lift relative overflow-hidden rounded-[26px] p-7 text-foreground md:p-9">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[radial-gradient(circle,rgba(255,203,69,0.22),transparent_70%)] blur-xl"
      />
      <div className="relative flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 rounded-full bg-gold px-4 py-1.5 text-xs font-extrabold uppercase tracking-[0.16em] text-[#1a1200] shadow-[0_6px_18px_rgba(255,170,0,0.35)]">
          <Crown className="animate-swing-top h-3.5 w-3.5" /> Ezana Pro
        </span>
        <span className="text-sm font-extrabold uppercase tracking-[0.16em] text-[#27d7f0]">
          Per course
        </span>
      </div>
      <p className="relative mt-7 font-display text-5xl font-black text-gold-gradient tabular-nums sm:text-6xl">
        {formatETB(priceEtb)}
      </p>
      <p className="relative mt-2 text-base text-[#aab2d8]">One-time payment. Full course, forever.</p>
      <ul className="relative mt-7 space-y-3.5">
        {PRO_BENEFITS.map((b) => (
          <li key={b} className="flex items-start gap-3 text-base font-medium text-[#e6eaff]">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2ee59d]/15 text-[#2ee59d]">
              <Check className="h-3.5 w-3.5" />
            </span>
            <span>{b}</span>
          </li>
        ))}
      </ul>
      {children && <div className="relative mt-8">{children}</div>}
    </div>
  );
}
