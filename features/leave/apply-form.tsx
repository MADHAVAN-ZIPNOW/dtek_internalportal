"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Paperclip, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { ApiError, api, uploadFile } from "@/lib/client";
import { todayKey } from "./dates";
import { type Overview, type Preview, fmtRange, pl } from "./types";

export function ApplyForm({ overview, onDone, preferWfh }: { overview: Overview; onDone: () => void; preferWfh?: boolean }) {
  const qc = useQueryClient();
  const t = todayKey();
  const [typeId, setTypeId] = React.useState(() => (preferWfh ? overview.types.find((x) => x.code === "WFH")?.id ?? "" : ""));
  const [start, setStart] = React.useState("");
  const [end, setEnd] = React.useState("");
  const [half, setHalf] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [file, setFile] = React.useState<{ url: string; name: string } | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const type = overview.types.find((x) => x.id === typeId);
  const bal = overview.balances.find((b) => b.leaveTypeId === typeId);
  const isWfh = type?.code === "WFH";

  const ready = !!typeId && !!start && !!end;
  const prev = useQuery({
    queryKey: ["leave-preview", typeId, start, end, half],
    queryFn: () => api.post<Preview>("/api/leave/preview", { leaveTypeId: typeId, startDate: start, endDate: end, halfDay: half }),
    enabled: ready, staleTime: 0, placeholderData: (p) => p,
  });
  const p = ready ? prev.data : undefined;

  const submit = useMutation({
    mutationFn: () => api.post<{ status: string }>("/api/leave/requests", { leaveTypeId: typeId, startDate: start, endDate: end, halfDay: half, reason, attachmentUrl: file?.url }),
    onSuccess: (r) => {
      toast.success(r.status === "APPROVED" ? "Leave approved automatically" : isWfh ? "Work from home request sent to your manager" : "Leave request sent to your manager");
      for (const k of ["leave-overview", "leave-requests", "leave-preview", "team"]) qc.invalidateQueries({ queryKey: [k] });
      onDone();
    },
    onError: (e) => { if (e instanceof ApiError) { setErrors(e.fields ?? {}); toast.error(e.message); } },
  });

  const onFile = async (f?: File) => {
    if (!f) return;
    setUploading(true); setErrors((x) => ({ ...x, attachment: "" }));
    try { const r = await uploadFile(f); setFile({ url: r.url, name: r.name }); } catch (e) { setErrors((x) => ({ ...x, attachment: e instanceof Error ? e.message : "Upload failed." })); } finally { setUploading(false); }
  };

  const localErr: Record<string, string> = {};
  if (start && end && end < start) localErr.endDate = "End date cannot be before the start date.";
  const fe = (k: string) => errors[k] || (p?.errors[k]) || localErr[k] || "";
  const canSend = ready && !!reason.trim() && !!p?.ok && (!type?.requiresAttachment || !!file) && !uploading;

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!typeId) er.leaveTypeId = "Choose a leave type.";
    if (!start) er.startDate = "Choose a start date.";
    if (!end) er.endDate = "Choose an end date.";
    if (reason.trim().length < 5) er.reason = "Please give a short reason (at least 5 characters).";
    if (type?.requiresAttachment && !file) er.attachment = `${type.name} needs a supporting document.`;
    setErrors(er);
    if (Object.keys(er).length || !p?.ok) return;
    submit.mutate();
  };

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title="Apply for leave" subtitle="Your manager is notified as soon as you submit." />
        <form onSubmit={go} className="grid gap-4 p-5 sm:grid-cols-2" noValidate>
          <div className="sm:col-span-2">
            <Field label="Leave type" hint={isWfh ? "Work from home needs your manager's approval but does not use any leave balance." : undefined} required error={fe("leaveTypeId")}>
              <Select value={typeId} onChange={(e) => { setTypeId(e.target.value); setFile(null); }}>
                <option value="">Select a leave type</option>
                {overview.types.map((x) => { const b = overview.balances.find((y) => y.leaveTypeId === x.id); return <option key={x.id} value={x.id}>{x.name}{b ? ` (${b.available} available)` : x.code === "WFH" ? " (no balance used)" : ""}</option>; })}
              </Select>
            </Field>
          </div>
          <Field label="From" required error={fe("startDate")}><Input type="date" value={start} min={`${t.slice(0, 4)}-01-01`} onChange={(e) => { setStart(e.target.value); if (!end || end < e.target.value || half) setEnd(e.target.value); }} /></Field>
          <Field label="To" required error={fe("endDate")}><Input type="date" value={end} min={start || undefined} disabled={half} onChange={(e) => setEnd(e.target.value)} /></Field>
          <div className="sm:col-span-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={half} onChange={(e) => { setHalf(e.target.checked); if (e.target.checked && start) setEnd(start); }} className="h-4 w-4 accent-[var(--color-brand,#6366f1)]" />
              Half day <span className="text-muted">(counts as 0.5 day, single date)</span>
            </label>
            {fe("halfDay") && <p role="alert" className="mt-1 text-xs text-bad">{fe("halfDay")}</p>}
          </div>
          <div className="sm:col-span-2">
            <Field label="Reason" required error={fe("reason")} hint={`${reason.length}/500`}><Textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Briefly explain the reason for your leave" /></Field>
          </div>
          <div className="sm:col-span-2">
            <Field label={`Attachment${type?.requiresAttachment ? "" : " (optional)"}`} required={type?.requiresAttachment} error={fe("attachment")} hint={type?.requiresAttachment ? `${type.name} requires a supporting document such as a medical certificate.` : "PDF or an image, up to the portal limit."}>
              <div>
                {file ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface2 px-3 py-2 text-sm"><span className="flex min-w-0 items-center gap-2"><Paperclip className="h-4 w-4 shrink-0 text-muted" aria-hidden /><span className="truncate">{file.name}</span></span>
                    <button type="button" onClick={() => setFile(null)} aria-label="Remove attachment" className="rounded p-1 text-muted hover:text-bad"><X className="h-4 w-4" /></button></div>
                ) : (
                  <Input type="file" accept=".pdf,image/*,.doc,.docx" disabled={uploading} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} className="h-auto py-2 file:mr-3 file:rounded-md file:border-0 file:bg-brand-soft file:px-3 file:py-1 file:text-sm file:text-brand" />
                )}
                {uploading && <p className="mt-1 text-xs text-muted">Uploading…</p>}
              </div>
            </Field>
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
            <Button type="submit" loading={submit.isPending} disabled={!canSend && ready && !!p && !p.ok}><Send className="h-4 w-4" aria-hidden />Submit request</Button>
          </div>
        </form>
      </Card>

      <div className="space-y-4 lg:col-span-1">
        <Card className="p-5" aria-live="polite">
          <h3 className="text-[15px] font-semibold">Summary</h3>
          {!ready ? <p className="mt-2 text-sm text-muted">Choose a leave type and dates to see how many days will be deducted.</p> : (
            <div className="mt-3 space-y-3">
              <div className="flex items-end justify-between"><span className="text-sm text-muted">{fmtRange(start, end >= start ? end : start)}</span>{prev.isFetching && <span className="text-xs text-muted">Checking…</span>}</div>
              <p className="text-4xl font-semibold tracking-tight">{p ? p.days : "–"}<span className="ml-1 text-base font-normal text-muted">{p ? (p.days === 1 ? "working day" : "working days") : ""}</span></p>
              <p className="text-xs text-muted">Weekends and company holidays are not counted.</p>
              {bal && p && <div className="rounded-xl bg-surface2 p-3 text-sm"><div className="flex justify-between"><span className="text-muted">Available</span><span className="font-medium">{pl(bal.available, "day")}</span></div><div className="mt-1 flex justify-between"><span className="text-muted">After this request</span><span className={`font-medium ${bal.available - p.days < 0 ? "text-bad" : "text-ok"}`}>{Math.max(-99, bal.available - p.days)}</span></div></div>}
              {p?.conflicts.map((c) => (
                <div key={c.id} role="alert" className="flex gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-warn"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span><strong>Overlaps with your {c.status.toLowerCase()} {c.type}</strong> ({fmtRange(c.startDate, c.endDate)}). Pick different dates or cancel that request first.</span></div>
              ))}
              {p && !p.conflicts.length && p.issues.map((m) => <div key={m} role="alert" className="flex gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-bad"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{m}</div>)}
              {p?.ok && <div className="flex gap-2 text-sm text-ok"><CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />No conflicts. Balance is sufficient.</div>}
            </div>
          )}
        </Card>
        {overview.workflow.autoApproveDays > 0 && <p className="px-1 text-xs text-muted">Requests up to {pl(overview.workflow.autoApproveDays, "day")} without a document are approved automatically.</p>}
      </div>
    </div>
  );
}
