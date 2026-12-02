"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Field, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/client";
import { toast } from "sonner";

function Reset() {
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const [password, setPassword] = React.useState("");
  const [again, setAgain] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const mismatch = again && again !== password ? "The two passwords do not match." : "";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { await api.post("/api/auth/forgot", { token, password }); toast.success("Password changed. Please sign in."); router.push("/login"); }
    catch (err) { setError(err instanceof ApiError ? err.message : "Try again."); setBusy(false); }
  };
  if (!token) return <p className="text-sm">This link is not valid. <Link href="/forgot-password" className="text-brand underline">Ask for a new one</Link>.</p>;
  return (
    <form onSubmit={submit} className="pop space-y-4" noValidate>
      <h2 className="text-2xl font-semibold tracking-tight">Choose a new password</h2>
      <Field label="New password" hint="At least 8 characters, with a letter and a number." required><Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus /></Field>
      <Field label="Repeat password" error={mismatch} required><Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!password || password !== again}>Save password</Button>
    </form>
  );
}
export default function ResetPage() { return <React.Suspense><Reset /></React.Suspense>; }
