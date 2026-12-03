import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("h-9 w-9", className)} aria-hidden>
      <defs>
        <linearGradient id="ezanaMarkBg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1b2a6b" />
          <stop offset="100%" stopColor="#3b9dff" />
        </linearGradient>
        <linearGradient id="ezanaMarkGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffe88f" />
          <stop offset="55%" stopColor="#ffcb45" />
          <stop offset="100%" stopColor="#ff9a00" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#ezanaMarkBg)" />
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="10.25" fill="none" stroke="rgba(255,203,69,0.45)" strokeWidth="1.2" />
      <path d="M16 33V12.5L20 7l4 5.5V33z" fill="url(#ezanaMarkGold)" />
      <path d="M17.5 16h5M17.5 20h5M17.5 24h5M17.5 28h5" stroke="#0c153d" strokeWidth="1.4" />
      <path d="M11 33h18" stroke="#ffcb45" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className }: { light?: boolean; className?: string }) {
  return (
    <Link to="/" className={cn("group flex items-center gap-2.5 whitespace-nowrap", className)} aria-label="Ezana Academy home">
      <LogoMark className="shrink-0 transition-transform duration-500 group-hover:rotate-6" />
      <span className="leading-none">
        <span className="block font-display text-lg font-black uppercase tracking-[0.14em] text-gold">
          Ezana
        </span>
        <span className="block text-[10px] font-extrabold uppercase tracking-[0.28em] text-[#27d7f0]">
          Academy
        </span>
      </span>
    </Link>
  );
}
