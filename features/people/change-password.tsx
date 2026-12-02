"use client";
import * as React from "react";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { Button, Card, CardHeader, Field, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/client";

export function ChangePassword() {
  const [f, setF] = React.useState({ current: "", next: "", again: "" });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const mismatch = f.again && f.again !== f.next ? "The two passwords do not match." : "";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErrors({});
    try { await api.post("/api/me/password", { current: f.current, next: f.next }); toast.success("Password changed."); setF({ current: "", next: "", again: "" }); }
    catch (err) { if (err instanceof ApiError) setErrors(err.fields ?? { _: err.message }); } finally { setBusy(false); }
  };
  return (
    <Card className="mt-6 max-w-xl">
      <CardHeader title={<span className="inline-flex items-center gap-2"><KeyRound className="h-4 w-4 text-brand" />Change password</span>} subtitle="At least 10 characters, with a letter and a number." />
      <form onSubmit={submit} className="space-y-4 p-5" noValidate>
        <Field label="Current password" error={errors.current} required><Input type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>
        <Field label="New password" error={errors.next} required><Input type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></Field>
        <Field label="Repeat new password" error={mismatch} required><Input type="password" autoComplete="new-password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} /></Field>
        {errors._ && <p role="alert" className="text-sm text-bad">{errors._}</p>}
        <Button type="submit" loading={busy} disabled={!f.current || !f.next || f.next !== f.again}>Change password</Button>
      </form>
    </Card>
  );
}
