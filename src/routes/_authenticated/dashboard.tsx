import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site/SiteHeader";
import { CosmicSky } from "@/components/site/PublicLayout";
import { useAuth } from "@/lib/auth";
import { usePaymentsData } from "@/components/dashboard/PaymentsManager";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Ezana Academy" },
      { name: "description", content: "Your Ezana Academy learning dashboard." },
      { property: "og:title", content: "Dashboard — Ezana Academy" },
      { property: "og:description", content: "Your Ezana Academy learning dashboard." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DashboardLayout,
});

function DashboardLayout() {
  const { user, isStaff } = useAuth();
  const { payments } = usePaymentsData(isStaff, user?.id);
  const pendingCount = payments.filter((p) => p.status === "pending").length;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const showTopSubNav = !isStaff || pathname !== "/dashboard";

  return (
    <div className="relative min-h-screen">
      <CosmicSky />
      <SiteHeader />
      <div
        className={
          isStaff && pathname === "/dashboard"
            ? "mx-auto max-w-[1600px] px-4 py-6 sm:px-6 print:max-w-none print:p-0"
            : "mx-auto max-w-7xl px-4 py-10 sm:px-6 print:max-w-none print:p-0"
        }
      >
        {showTopSubNav && (
          <nav className="mb-8 flex flex-wrap items-center gap-2 text-sm font-bold print:hidden">
            <Link
              to="/dashboard"
              activeOptions={{ exact: true }}
              className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-[#cdd4f5] transition-all hover:border-primary/50 hover:text-white data-[status=active]:border-transparent data-[status=active]:bg-emerald-gradient data-[status=active]:text-white data-[status=active]:shadow-[0_6px_18px_rgba(80,120,255,0.4)]"
            >
              {isStaff ? "Owner dashboard" : "My courses"}
            </Link>
            <Link
              to="/dashboard/payments"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-[#cdd4f5] transition-all hover:border-primary/50 hover:text-white data-[status=active]:border-transparent data-[status=active]:bg-emerald-gradient data-[status=active]:text-white data-[status=active]:shadow-[0_6px_18px_rgba(80,120,255,0.4)]"
            >
              <span>{isStaff ? "Payment receipts" : "My payments"}</span>
              {pendingCount > 0 && (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-gold px-1.5 py-0.5 text-[11px] font-black leading-none text-[#1a1200]">
                  {pendingCount}
                </span>
              )}
            </Link>
            <Link
              to="/pro"
              className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-[#cdd4f5] transition-all hover:border-gold/60 hover:text-gold"
            >
              Ezana Pro
            </Link>
          </nav>
        )}
        <Outlet />
      </div>
    </div>
  );
}
