import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Mail, MapPin, Phone } from "lucide-react";
import { Logo } from "./Logo";
import { settingsQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";

export function SiteFooter({ className }: { className?: string }) {
  const { data: s } = useQuery(settingsQuery);
  return (
    <footer className={cn("relative mt-20 border-t border-white/12 bg-[#050818]/75 text-[#8f98c2]", className)}>
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-6 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo />
          <p className="mt-4 max-w-md text-base leading-relaxed text-[#aab2d8]">
            {s?.description ||
              "Ezana Academy brings practical, career-ready learning to every Ethiopian learner, wherever they are."}
          </p>
        </div>
        <div>
          <h4 className="font-display text-sm font-extrabold uppercase tracking-[0.18em] text-gold">
            Explore
          </h4>
          <ul className="mt-4 space-y-2.5 text-base text-[#dfe5ff]">
            <li><Link to="/about" className="transition-colors hover:text-gold">About us</Link></li>
            <li><Link to="/courses" className="transition-colors hover:text-gold">All courses</Link></li>
            <li><Link to="/pro" className="transition-colors hover:text-gold">Ezana Pro</Link></li>
            <li><Link to="/contact" className="transition-colors hover:text-gold">Contact</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="font-display text-sm font-extrabold uppercase tracking-[0.18em] text-gold">
            Reach us
          </h4>
          <ul className="mt-4 space-y-3 text-base text-[#dfe5ff]">
            <li className="flex items-start gap-2.5">
              <MapPin className="mt-1 h-4 w-4 shrink-0 text-[#27d7f0]" />
              <span>{s?.address || "Addis Ababa, Ethiopia"}</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 shrink-0 text-[#27d7f0]" />
              <a href="tel:+251915508167" className="transition-colors hover:text-gold">+251915508167</a>
            </li>
            <li className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 shrink-0 text-[#27d7f0]" />
              <a href={`mailto:${s?.email || "hello@ezanaacademy.et"}`} className="transition-colors hover:text-gold">
                {s?.email || "hello@ezanaacademy.et"}
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-sm text-[#8f98c2]">
        © {new Date().getFullYear()} {s?.name || "Ezana Academy"}. All rights reserved.
      </div>
    </footer>
  );
}
