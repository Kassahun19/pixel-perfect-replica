import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LayoutDashboard, LogOut, Menu, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Logo } from "./Logo";
import { useAuth, initials, displayName } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const NAV = [
  { to: "/", label: "Home" },
  { to: "/about", label: "About" },
  { to: "/courses", label: "Courses" },
  { to: "/contact", label: "Contact" },
] as const;

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/login", replace: true });
  }

  return (
    <header
      className={cn(
        "relative md:sticky top-0 z-50 transition-all duration-300 print:hidden",
        scrolled
          ? "border-b border-white/15 bg-[#050818]/88 shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-xl"
          : "border-b border-white/12 bg-[#050818]/72 backdrop-blur-xl",
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-6">
        <Logo />

        <nav className="hidden items-center gap-1 md:flex">
          {NAV.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              activeOptions={{ exact: n.to === "/" }}
              className="group/nav relative whitespace-nowrap rounded-full px-4 py-2 text-[15px] font-bold text-[#cdd4f5] transition-colors hover:text-white data-[status=active]:text-white"
            >
              {({ isActive }) => (
                <>
                  {n.label}
                  <span
                    className={cn(
                      "absolute inset-x-4 bottom-0.5 h-0.5 origin-left rounded-full bg-gold transition-transform duration-300",
                      isActive ? "scale-x-100" : "scale-x-0 group-hover/nav:scale-x-75",
                    )}
                  />
                </>
              )}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          {user ? (
            <>
              <Button asChild variant="outlineLight" size="sm" className="rounded-full px-4">
                <Link to="/dashboard">
                  <LayoutDashboard /> Dashboard
                </Link>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-emerald-gradient text-sm font-bold text-white ring-2 ring-gold/60 transition-transform hover:scale-105">
                  {initials(profile)}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="truncate">
                    {displayName(profile) || user.email}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate({ to: "/dashboard" })}>
                    <LayoutDashboard className="mr-2 h-4 w-4" /> Dashboard
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={signOut}>
                    <LogOut className="mr-2 h-4 w-4" /> Log out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              <Button asChild variant="ghost" className="text-[15px] font-bold text-[#cdd4f5] hover:text-white">
                <Link to="/login">Login</Link>
              </Button>
              <Button asChild variant="hero" size="sm" className="h-10 rounded-full px-5 text-[15px] shadow-[0_6px_18px_rgba(255,170,0,0.35)]">
                <Link to="/register">Get started</Link>
              </Button>
            </>
          )}
        </div>

        <button
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] text-foreground md:hidden"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? "Close menu" : "Open menu"}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="animate-fade-up border-t border-white/12 bg-[#070b24]/95 px-5 pb-6 pt-3 backdrop-blur-xl md:hidden">
          <nav className="flex flex-col gap-1">
            {NAV.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                onClick={() => setOpen(false)}
                activeOptions={{ exact: n.to === "/" }}
                className="rounded-xl px-3 py-3 text-base font-bold text-[#cdd4f5] transition-colors data-[status=active]:bg-white/10 data-[status=active]:text-gold"
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {user ? (
              <>
                <Button asChild variant="hero" size="sm" className="h-10 rounded-full" onClick={() => setOpen(false)}>
                  <Link to="/dashboard">Dashboard</Link>
                </Button>
                <Button variant="outline" size="sm" className="h-10 rounded-full" onClick={signOut}>
                  Log out
                </Button>
              </>
            ) : (
              <>
                <Button asChild variant="outline" size="sm" className="h-10 rounded-full" onClick={() => setOpen(false)}>
                  <Link to="/login">Login</Link>
                </Button>
                <Button asChild variant="hero" size="sm" className="h-10 rounded-full" onClick={() => setOpen(false)}>
                  <Link to="/register">Get started</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
