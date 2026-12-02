"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, KeyRound, Plug } from "lucide-react";
import { Badge, Button, Card, CardHeader, ErrorState, Field, Input, PageHeader, Skeleton } from "@/components/ui";
import { api, ApiError } from "@/lib/client";
import { cn } from "@/lib/utils";

type Settings = {
  brand: { name: string; accent: string };
  features: { learning: boolean; careers: boolean; events: boolean; attendance: boolean };
  sessionIdleMinutes: number;
  integrations: { key: string; name: string; text: string; env: string[]; configured: boolean }[];
};
const FEATURE_LABELS: Record<keyof Settings["features"], [string, string]> = {
  learning: ["Learning & career", "Courses, skills and career paths."], careers: ["Internal careers", "Open roles employees can browse and apply for."],
  events: ["Events", "Company events, registrations and calendar."], attendance: ["Attendance", "Check-in, check-out and regularisation."],
};
const EXPORTS = [["employees", "Employees"], ["leave", "Leave requests"], ["tickets", "IT tickets"], ["requests", "HR requests"], ["audit", "Audit log"]] as const;

export function SettingsAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-settings"], queryFn: () => api.get<Settings>("/api/admin/settings") });
  const [draft, setF] = React.useState<Settings | null>(null);
  const f = draft ?? q.data ?? null;
  const [err, setErr] = React.useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (s: Settings) => api.put<Settings>("/api/admin/settings", { brand: s.brand, features: s.features, sessionIdleMinutes: s.sessionIdleMinutes }),
    onSuccess: (r) => { toast.success("Settings saved."); setErr({}); setF(null); qc.setQueryData(["admin-settings"], r); },
    onError: (e) => { setErr(e instanceof ApiError ? e.fields ?? { _: e.message } : { _: "Could not save." }); toast.error("Please check the highlighted fields."); },
  });
  if (q.error) return <Card><ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /></Card>;
  if (!f) return <div className="space-y-4"><Skeleton className="h-10 w-64" />{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>;
  const dirty = draft !== null && JSON.stringify({ ...f, integrations: 0 }) !== JSON.stringify({ ...q.data!, integrations: 0 });
  const accentOk = /^#[0-9a-fA-F]{6}$/.test(f.brand.accent);

  return (
    <div>
      <PageHeader title="System settings" subtitle="Branding, features and integrations. Every change is audited."
        actions={<><Button variant="secondary" disabled={!dirty} onClick={() => { setF(null); setErr({}); }}>Discard</Button><Button disabled={!dirty} loading={save.isPending} onClick={() => save.mutate(f)}>Save changes</Button></>} />
      {err._ && <p role="alert" className="mb-4 text-sm text-bad">{err._}</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="pb-5">
          <CardHeader title="Branding" subtitle="Company name and accent colour." />
          <div className="mt-4 space-y-4 px-5">
            <Field label="Company name" error={err["brand.name"]} required><Input value={f.brand.name} onChange={(e) => setF({ ...f, brand: { ...f.brand, name: e.target.value } })} maxLength={60} /></Field>
            <Field label="Accent colour" error={err["brand.accent"] ?? (accentOk ? undefined : "Use a hex colour such as #4f46e5.")} required>
              <div className="flex items-center gap-2">
                <input type="color" aria-label="Pick accent colour" value={accentOk ? f.brand.accent : "#4f46e5"} onChange={(e) => setF({ ...f, brand: { ...f.brand, accent: e.target.value } })} className="h-10 w-12 cursor-pointer rounded-lg border border-line bg-surface p-1" />
                <Input value={f.brand.accent} onChange={(e) => setF({ ...f, brand: { ...f.brand, accent: e.target.value } })} className="font-mono" maxLength={7} />
              </div>
            </Field>
            <div aria-label="Live preview" className="rounded-xl border border-line bg-surface2 p-4">
              <p className="mb-2 text-xs text-muted">Live preview</p>
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl text-lg font-bold text-white" style={{ background: accentOk ? f.brand.accent : "#4f46e5" }}>{(f.brand.name.trim()[0] ?? "N").toUpperCase()}</span>
                <div><p className="text-sm font-semibold">{f.brand.name || "Company name"}</p><p className="text-xs text-muted">Employee Portal</p></div>
                <span className="ml-auto rounded-lg px-3 py-1.5 text-xs font-medium text-white" style={{ background: accentOk ? f.brand.accent : "#4f46e5" }}>Primary button</span>
              </div>
            </div>
            <p className="text-xs text-muted">The accent is stored as <code>brand.accent</code>; modules read it from system settings.</p>
          </div>
        </Card>

        <Card className="pb-3">
          <CardHeader title="Features & session" subtitle="Turn modules on or off for everyone." />
          <div className="mt-2 divide-y divide-line px-5">
            {(Object.keys(f.features) as (keyof Settings["features"])[]).map((k) => (
              <label key={k} className="flex cursor-pointer items-center justify-between gap-4 py-3.5">
                <span><span className="block text-sm font-medium">{FEATURE_LABELS[k][0]}</span><span className="block text-sm text-muted">{FEATURE_LABELS[k][1]}</span></span>
                <input type="checkbox" role="switch" className="peer sr-only" checked={f.features[k]} onChange={(e) => setF({ ...f, features: { ...f.features, [k]: e.target.checked } })} />
                <span aria-hidden className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand", f.features[k] ? "bg-brand" : "bg-line")}>
                  <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", f.features[k] ? "left-[22px]" : "left-0.5")} />
                </span>
              </label>
            ))}
            <div className="py-3.5"><Field label="Session idle timeout (minutes)" error={err.sessionIdleMinutes} hint="Stored as session.idleMinutes. Signing out after inactivity is enforced by the session layer.">
              <Input type="number" min={5} max={480} value={f.sessionIdleMinutes} onChange={(e) => setF({ ...f, sessionIdleMinutes: Number(e.target.value) })} className="w-32" /></Field></div>
          </div>
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-base font-semibold">Integrations</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {f.integrations.map((i) => (
          <Card key={i.key} className="p-5">
            <div className="flex items-start justify-between gap-2"><div className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand"><Plug className="h-4 w-4" /></span><h3 className="text-sm font-semibold">{i.name}</h3></div>
              <Badge tone={i.configured ? "green" : "gray"}>{i.configured ? "Configured" : "Not configured"}</Badge></div>
            <p className="mt-3 text-sm text-muted">{i.text}</p>
            <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-muted"><KeyRound className="h-3.5 w-3.5" />Set <span className="flex flex-wrap gap-1">{i.env.map((e) => <code key={e} className="rounded bg-surface2 px-1.5 py-0.5">{e}</code>)}</span> in the server environment.</p>
          </Card>
        ))}
      </div>

      <h2 className="mb-3 mt-8 text-base font-semibold">Data export</h2>
      <Card className="p-5">
        <p className="mb-3 text-sm text-muted">Download a CSV of the full dataset. Each export is recorded in the audit log.</p>
        <div className="flex flex-wrap gap-2">{EXPORTS.map(([k, l]) => <a key={k} href={`/api/admin/export?entity=${k}`}><Button variant="secondary" size="sm"><Download className="h-4 w-4" />{l}</Button></a>)}</div>
      </Card>
    </div>
  );
}
