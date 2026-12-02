import { createFileRoute } from "@tanstack/react-router";
import { RoleDashboard } from "@/components/dashboard/RoleDashboard";

export const Route = createFileRoute("/_authenticated/dashboard/")({
  head: () => ({ meta: [
    { title: "My dashboard — Ezana Academy" },
    { name: "description", content: "Manage your Ezana Academy learning, courses, and account." },
    { property: "og:title", content: "My dashboard — Ezana Academy" },
    { property: "og:description", content: "Your Ezana Academy learning and academy management dashboard." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: DashboardHome,
});

function DashboardHome() {
  return <RoleDashboard />;
}
