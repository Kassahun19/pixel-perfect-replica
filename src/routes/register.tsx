import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, MailCheck } from "lucide-react";
import { z } from "zod";
import { AuthShell } from "@/components/site/AuthShell";
import { GoogleAuthButton } from "@/components/site/GoogleAuthButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { emailRule, passwordRule } from "@/lib/validation";

export const Route = createFileRoute("/register")({
  head: () => ({
    meta: [
      { title: "Get started — Ezana Academy" },
      { name: "description", content: "Create your free Ezana Academy account and watch 1 free preview video in every course." },
      { property: "og:title", content: "Get started — Ezana Academy" },
      { property: "og:description", content: "Create a free account and start learning today." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Register,
});


const schema = z
  .object({
    first_name: z.string().trim().min(1, "Enter your first name").max(60),
    last_name: z.string().trim().min(1, "Enter your last name").max(60),
    email: emailRule,
    password: passwordRule,
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { message: "Passwords don't match", path: ["confirm"] });

function Register() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [form, setForm] = useState({ first_name: "", last_name: "", email: "", password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) navigate({ to: "/dashboard", replace: true });
  }, [user, loading, navigate]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message);
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo: `${window.location.origin}/dashboard`,
        data: { first_name: parsed.data.first_name, last_name: parsed.data.last_name },
      },
    });
    setBusy(false);
    if (error) {
      if (/already registered|already exists/i.test(error.message)) {
        toast.error("This email is already registered. Please log in instead.");
      } else {
        toast.error(error.message);
      }
      return;
    }
    if (data.session) {
      toast.success("Welcome to Ezana Academy!");
      window.location.replace("/dashboard");
    } else {
      setSentTo(parsed.data.email);
    }
  }

  if (sentTo) {
    return (
      <AuthShell title="Check your email" subtitle="One last step to activate your account.">
        <div className="rounded-2xl border border-border bg-card p-8 text-center">
          <MailCheck className="mx-auto h-12 w-12 text-primary" />
          <p className="mt-4">We sent a confirmation link to <strong>{sentTo}</strong>. Click it to open your dashboard.</p>
          <Button asChild variant="outline" className="mt-6"><Link to="/login">Back to login</Link></Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Create your account" subtitle="Start free. Watch 1 preview video in every course.">
      <GoogleAuthButton label="Sign up with Google" disabled={busy} />
      <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wider text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        <span>or</span>
        <span className="h-px flex-1 bg-border" />
      </div>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="first_name" className="text-[15px]">First name</Label>
            <Input id="first_name" value={form.first_name} onChange={set("first_name")} className="h-11 text-base" autoComplete="given-name" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="last_name" className="text-[15px]">Last name</Label>
            <Input id="last_name" value={form.last_name} onChange={set("last_name")} className="h-11 text-base" autoComplete="family-name" />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="email" className="text-[15px]">Email</Label>
          <Input id="email" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={form.email} onChange={set("email")} className="h-11 text-base" autoComplete="email" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password" className="text-[15px]">Password</Label>
          <PasswordInput id="password" value={form.password} onChange={set("password")} className="h-11 text-base" autoComplete="new-password" />
          <p className="text-sm text-muted-foreground">At least 8 characters, with a letter and a number.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm" className="text-[15px]">Confirm password</Label>
          <PasswordInput id="confirm" value={form.confirm} onChange={set("confirm")} className="h-11 text-base" autoComplete="new-password" />
        </div>
        <Button type="submit" variant="emerald" size="lg" className="w-full" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-base text-muted-foreground">
        Already have an account? <Link to="/login" className="font-semibold text-primary hover:underline">Login</Link>
      </p>
    </AuthShell>
  );
}
