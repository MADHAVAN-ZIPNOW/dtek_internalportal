"use client";
import * as React from "react";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/client";

export default function ForgotPage() {
  const [email, setEmail] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<{ link?: string } | null>(null);
  const [error, setError] = React.useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { setDone(await api.post("/api/auth/forgot", { email })); } catch (err) { setError(err instanceof ApiError ? err.message : "Try again."); } finally { setBusy(false); }
  };
  if (done) return (
    <div className="pop text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand"><MailCheck className="h-6 w-6" /></span>
      <h2 className="mt-4 text-2xl font-semibold">Check your email</h2>
      <p className="mt-2 text-sm text-muted">If an account exists for {email}, a reset link is on its way. It works for 30 minutes.</p>
      {done.link && <p className="mt-4 break-all rounded-lg bg-surface2 p-3 text-left text-xs">Prototype only: <Link className="text-brand underline" href={done.link}>open the reset link</Link></p>}
      <Link href="/login" className="mt-6 inline-block text-sm font-medium text-brand hover:underline">Back to sign in</Link>
    </div>
  );
  return (
    <form onSubmit={submit} className="pop space-y-4" noValidate>
      <h2 className="text-2xl font-semibold tracking-tight">Reset your password</h2>
      <p className="text-sm text-muted">Enter your work email and we will send you a reset link.</p>
      <Field label="Work email" required><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></Field>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!email}>Send reset link</Button>
      <p className="text-center text-sm"><Link href="/login" className="font-medium text-brand hover:underline">Back to sign in</Link></p>
    </form>
  );
}
