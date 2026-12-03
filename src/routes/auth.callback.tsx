import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { AuthShell } from "@/components/site/AuthShell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth/callback")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Signing in — Ezana Academy" },
      { name: "description", content: "Completing your sign-in to Ezana Academy." },
      { property: "og:title", content: "Signing in — Ezana Academy" },
      { property: "og:description", content: "Completing your sign-in to Ezana Academy." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthCallback,
});

function readAuthError(): string | null {
  const search = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const desc = search.get("error_description") ?? hash.get("error_description");
  const err = search.get("error") ?? hash.get("error");
  return desc || err;
}

function AuthCallback() {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const urlError = readAuthError();
    if (urlError) {
      setErrorMessage(urlError);
      return;
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (session && (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED")) {
        window.location.replace("/dashboard");
      }
    });

    async function finishSignIn() {
      const code = new URLSearchParams(window.location.search).get("code");
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!active) return;
        if (error) {
          setErrorMessage(error.message);
          return;
        }
        window.location.replace("/dashboard");
        return;
      }

      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      if (error) {
        setErrorMessage(error.message);
        return;
      }
      if (data.session) {
        window.location.replace("/dashboard");
        return;
      }

      window.setTimeout(async () => {
        if (!active) return;
        const { data: retry } = await supabase.auth.getSession();
        if (!active) return;
        if (retry.session) window.location.replace("/dashboard");
        else setErrorMessage("Sign-in did not complete. Please try again.");
      }, 3000);
    }

    void finishSignIn();

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return (
    <AuthShell
      title={errorMessage ? "Sign-in didn't finish" : "Signing you in"}
      subtitle={errorMessage ? "We couldn't complete your Google sign-in." : "Taking you to your dashboard now."}
    >
      {errorMessage ? (
        <div className="space-y-5 rounded-2xl border border-border bg-card p-6 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
          <p className="text-sm text-muted-foreground">{errorMessage}</p>
          <Button asChild variant="emerald" className="w-full">
            <Link to="/login">Back to login</Link>
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 py-8 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm">Completing sign-in…</p>
        </div>
      )}
    </AuthShell>
  );
}