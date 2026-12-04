import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GoogleAuthButton } from "@/components/site/GoogleAuthButton";

const mocks = vi.hoisted(() => ({ signIn: vi.fn(), error: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { signInWithOAuth: mocks.signIn } },
}));
vi.mock("sonner", () => ({ toast: { error: mocks.error } }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Google sign-in", () => {
  it("requests Google sign-in returning to the public same-origin callback", async () => {
    mocks.signIn.mockResolvedValue({ error: null });
    render(<GoogleAuthButton />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(mocks.signIn).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    }));
  });

  it("allows another attempt after the provider rejects sign-in", async () => {
    mocks.signIn.mockResolvedValue({ error: { message: "provider is not enabled" } });
    render(<GoogleAuthButton />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(mocks.signIn).toHaveBeenCalledTimes(2));
  });
});