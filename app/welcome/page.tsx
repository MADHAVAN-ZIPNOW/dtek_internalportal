"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Field, Input, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/client";
import { Brand } from "@/components/layout/shell";

export default function Welcome() {
  const router = useRouter();
  const [f, setF] = React.useState({ phone: "", bio: "", emergencyContact: "", showPhone: false });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErrors({});
    try { await api.post("/api/me/onboard", f); router.push("/dashboard"); router.refresh(); }
    catch (err) { if (err instanceof ApiError) setErrors(err.fields ?? { _: err.message }); setBusy(false); }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg p-6">
      <Card className="pop w-full max-w-lg p-8">
        <Brand />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Welcome to Nexora 👋</h1>
        <p className="mt-1 text-sm text-muted">Two minutes to set up your profile. You can change all of this later.</p>
        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          <Field label="Mobile number" error={errors.phone} required><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+91 98765 43210" /></Field>
          <Field label="Emergency contact" error={errors.emergencyContact} hint="Name and number. Only HR can see this." required><Input value={f.emergencyContact} onChange={(e) => setF({ ...f, emergencyContact: e.target.value })} /></Field>
          <Field label="About you" error={errors.bio} hint="One or two lines your teammates will see."><Textarea value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} maxLength={300} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.showPhone} onChange={(e) => setF({ ...f, showPhone: e.target.checked })} />Show my mobile number in the people directory</label>
          {errors._ && <p role="alert" className="text-sm text-bad">{errors._}</p>}
          <Button type="submit" size="lg" className="w-full" loading={busy}>Save and continue</Button>
        </form>
      </Card>
    </div>
  );
}
