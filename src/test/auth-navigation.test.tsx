import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthShell } from "@/components/site/AuthShell";

const mockAuthState: {
  user: { id: string; email: string } | null;
  profile: { first_name: string; last_name: string } | null;
} = {
  user: null,
  profile: null,
};

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    className,
    onClick,
    "aria-label": ariaLabel,
  }: {
    to: string;
    children: ReactNode | ((opts: { isActive: boolean }) => ReactNode);
    className?: string;
    onClick?: () => void;
    "aria-label"?: string;
  }) => (
    <a href={to} className={className} onClick={onClick} aria-label={ariaLabel}>
      {typeof children === "function" ? children({ isActive: false }) : children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => mockAuthState,
  initials: () => "EA",
  displayName: () => "Ezana User",
}));

vi.mock("@/lib/queries", () => ({
  settingsQuery: {
    queryKey: ["settings"],
    queryFn: async () => null,
  },
}));

function renderAuthShell() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthShell title="Create your account" subtitle="Start free.">
        <form>
          <button type="submit">Create account</button>
        </form>
      </AuthShell>
    </QueryClientProvider>,
  );
}

describe("AuthShell navigation", () => {
  it("renders site header, Back to home, mobile menu, and footer links on auth pages", () => {
    mockAuthState.user = null;
    mockAuthState.profile = null;
    renderAuthShell();

    expect(screen.getAllByRole("link", { name: "Home" }).some((el) => el.getAttribute("href") === "/")).toBe(true);
    expect(screen.getAllByRole("link", { name: "About" }).some((el) => el.getAttribute("href") === "/about")).toBe(true);
    expect(screen.getAllByRole("link", { name: "Courses" }).some((el) => el.getAttribute("href") === "/courses")).toBe(
      true,
    );
    expect(screen.getAllByRole("link", { name: "Contact" }).some((el) => el.getAttribute("href") === "/contact")).toBe(
      true,
    );
    expect(screen.getAllByRole("link", { name: /Back to home/i }).length).toBeGreaterThanOrEqual(1);

    const menuBtn = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(menuBtn);
    expect(screen.getByRole("button", { name: "Close menu" })).toBeInTheDocument();
  });

  it("exposes Dashboard navigation on auth pages when signed in", () => {
    mockAuthState.user = { id: "user-1", email: "user@example.com" };
    mockAuthState.profile = { first_name: "Ezana", last_name: "User" };
    renderAuthShell();

    expect(
      screen.getAllByRole("link", { name: /Dashboard/i }).some((el) => el.getAttribute("href") === "/dashboard"),
    ).toBe(true);
  });
});
