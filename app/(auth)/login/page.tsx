"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/client";

const DEMO = [
  { role: "Employee", email: "priya.raman@nexora.example" },
  { role: "Manager", email: "arjun.krishnan@nexora.example" },
  { role: "HR Admin", email: "kavya.menon@nexora.example" },
  { role: "IT Admin", email: "vikram.shetty@nexora.example" },
  { role: "Super Admin", email: "admin@nexora.example" },
];

function LoginForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [show, setShow] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await api.post<{ next: string }>("/api/auth/login", { email, password });
      const next = sp.get("next");
      router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : r.next);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not sign in. Please try again.");
      setBusy(false);
    }
  };

  return (
    <div className="pop">
      <h2 className="text-2xl font-semibold tracking-tight">Welcome back</h2>
      <p className="mt-1 text-sm text-muted">Sign in to the Nexora Employee Portal.</p>
      {sp.get("expired") && <p role="status" className="mt-4 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-warn">Your session ended for security. Please sign in again.</p>}

      <button type="button" onClick={() => setError("Single sign-on is connected in production. For this prototype, use your email and password below.")}
        className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-line bg-surface text-sm font-medium hover:bg-surface2">
        <ShieldCheck className="h-4 w-4 text-brand" />Continue with company SSO
      </button>
      <div className="my-5 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />or use email<span className="h-px flex-1 bg-line" /></div>

      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Work email" required><Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@nexora.example" autoFocus /></Field>
        <Field label="Password" required>
          <div className="relative">
            <Input type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="pr-10" />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
          </div>
        </Field>
        {error && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-bad">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>Sign in</Button>
        <p className="text-center text-sm"><Link href="/forgot-password" className="font-medium text-brand hover:underline">Forgot your password?</Link></p>
      </form>

      <div className="mt-8 rounded-xl border border-dashed border-line p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Demo accounts · password <code className="rounded bg-surface2 px-1">Nexora@2026</code></p>
        <div className="grid grid-cols-2 gap-1.5">
          {DEMO.map((d) => (
            <button key={d.email} type="button" onClick={() => { setEmail(d.email); setPassword("Nexora@2026"); setError(""); }} className="rounded-lg border border-line px-2.5 py-1.5 text-left text-xs hover:bg-surface2">
              <span className="block font-medium">{d.role}</span><span className="block truncate text-muted">{d.email.split("@")[0]}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <React.Suspense><LoginForm /></React.Suspense>;
}
