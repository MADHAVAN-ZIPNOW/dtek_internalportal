"use client";
/** Shared building blocks for HR requests and IT tickets: SLA badge, raise form, detail drawer (timeline, comments, admin controls). */
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Circle, Clock, EyeOff, Lock, Paperclip, Send, UserRound } from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";
import { Avatar, Badge, Button, ErrorState, Field, Input, Select, Skeleton, StatusBadge, Textarea, Drawer, label } from "@/components/ui";
import { api, ApiError, uploadFile } from "@/lib/client";
import { cn, fmtDate, fmtDateTime, timeAgo } from "@/lib/utils";

export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const STATUSES = ["OPEN", "IN_PROGRESS", "ON_HOLD", "RESOLVED", "CLOSED"] as const;
export const SLA_HINT = "Target resolution: urgent 1 day, high 2 days, medium 3 days, low 5 days.";

export type Person = { id: string; name: string };
export type WorkRow = {
  id: string; code: string; category: string; subject: string; description: string; priority: string; status: string; attachmentUrl: string;
  dueAt: string; createdAt: string; updatedAt: string; overdue: boolean; requester: Person & { email: string }; assignee: Person | null;
};
type Comment = { id: string; body: string; internal: boolean; createdAt: string; author: Person; mine: boolean; staff: boolean };
type TimelineEvent = { at: string; text: string; kind: string };
export type WorkDetailData = WorkRow & { comments: Comment[]; timeline: TimelineEvent[] };

export const isDone = (s: string) => s === "RESOLVED" || s === "CLOSED";
export const errMsg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.");

/** "Due in 2 days", "Overdue by 1 day" or "Resolved". */
export function SlaBadge({ dueAt, status, compact }: { dueAt: string; status: string; compact?: boolean }) {
  if (isDone(status)) return <Badge tone="green"><CheckCircle2 className="h-3 w-3" aria-hidden />{compact ? "Done" : "Completed"}</Badge>;
  const due = new Date(dueAt);
  const late = due.getTime() < Date.now();
  const soon = !late && due.getTime() - Date.now() < 86_400_000;
  const dist = formatDistanceToNowStrict(due);
  return (
    <Badge tone={late ? "red" : soon ? "amber" : "gray"} className="whitespace-nowrap">
      <Clock className="h-3 w-3" aria-hidden />{late ? `Overdue by ${dist}` : `Due in ${dist}`}
    </Badge>
  );
}

export const PriorityBadge = ({ p }: { p: string }) => <StatusBadge status={p} />;

/* ---------------- Raise form ---------------- */
export type RaiseValues = { category: string; subject: string; description: string; priority: string; attachmentUrl: string };

export function RaiseForm({ endpoint, categories, initial, submitLabel, onDone, belowSubject, onSubjectChange, extra }: {
  endpoint: string; categories: string[]; initial?: Partial<RaiseValues>; submitLabel: string; onDone: (created: WorkRow) => void;
  belowSubject?: React.ReactNode; onSubjectChange?: (s: string) => void; extra?: React.ReactNode;
}) {
  const [v, setV] = React.useState<RaiseValues>(() => {
    const base: RaiseValues = { category: categories[0]!, subject: "", description: "", priority: "MEDIUM", attachmentUrl: "" };
    for (const k of Object.keys(base) as (keyof RaiseValues)[]) { const x = initial?.[k]; if (x) base[k] = x; }
    return base;
  });
  const [fileName, setFileName] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [uploading, setUploading] = React.useState(false);
  const qc = useQueryClient();
  const set = (k: keyof RaiseValues, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); if (k === "subject") onSubjectChange?.(val); };
  React.useEffect(() => { if (initial?.subject) onSubjectChange?.(initial.subject); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const m = useMutation({
    mutationFn: () => api.post<{ item: WorkRow }>(endpoint, v),
    onSuccess: (r) => { toast.success(`Submitted as ${r.item.code}`); qc.invalidateQueries({ queryKey: [endpoint] }); onDone(r.item); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errMsg(e)); },
  });

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try { const r = await uploadFile(f); set("attachmentUrl", r.url); setFileName(r.name); toast.success("File attached"); }
    catch (e) { toast.error(errMsg(e)); }
    finally { setUploading(false); }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (v.subject.trim().length < 5) local.subject = "Please enter at least 5 characters.";
    if (v.description.trim().length < 10) local.description = "Please describe the request in at least 10 characters.";
    setErrors(local);
    if (Object.keys(local).length) return;
    m.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" required error={errors.category}>
          <Select value={v.category} onChange={(e) => set("category", e.target.value)}>{categories.map((c) => <option key={c} value={c}>{label(c)}</option>)}</Select>
        </Field>
        <Field label="Priority" hint={SLA_HINT} error={errors.priority}>
          <Select value={v.priority} onChange={(e) => set("priority", e.target.value)}>{[...PRIORITIES].reverse().map((p) => <option key={p} value={p}>{label(p)}</option>)}</Select>
        </Field>
      </div>
      <Field label="Subject" required error={errors.subject}>
        <Input value={v.subject} maxLength={140} onChange={(e) => set("subject", e.target.value)} placeholder="A short summary of what you need" autoComplete="off" />
      </Field>
      {belowSubject}
      <Field label="Description" required error={errors.description} hint="Include anything that helps us act quickly: dates, amounts, error messages.">
        <Textarea rows={5} value={v.description} maxLength={5000} onChange={(e) => set("description", e.target.value)} />
      </Field>
      {extra}
      <div>
        <p className="mb-1.5 text-sm font-medium">Attachment <span className="font-normal text-muted">(optional)</span></p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-medium hover:bg-surface2 focus-within:ring-2 focus-within:ring-brand/25">
            <Paperclip className="h-4 w-4" aria-hidden />{uploading ? "Uploading…" : v.attachmentUrl ? "Replace file" : "Choose file"}
            <input type="file" className="sr-only" disabled={uploading} onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          {v.attachmentUrl && <span className="flex items-center gap-2 text-sm text-muted">{fileName || "Attached file"}<button type="button" className="text-bad hover:underline" onClick={() => { set("attachmentUrl", ""); setFileName(""); }}>Remove</button></span>}
        </div>
        {errors.attachmentUrl && <p role="alert" className="mt-1 text-xs text-bad">{errors.attachmentUrl}</p>}
      </div>
      <div className="flex justify-end pt-1"><Button type="submit" loading={m.isPending} disabled={uploading}><Send className="h-4 w-4" aria-hidden />{submitLabel}</Button></div>
    </form>
  );
}

/* ---------------- Detail drawer ---------------- */
export function WorkDetail({ base, id, onClose, admin, staff, onChanged }: { base: string; id: string | null; onClose: () => void; admin?: boolean; staff?: Person[]; onChanged?: () => void }) {
  const qc = useQueryClient();
  const key = [base, "detail", id];
  const q = useQuery({ queryKey: key, enabled: !!id, queryFn: () => api.get<{ item: WorkDetailData }>(`${base}/${id}`).then((r) => r.item), refetchInterval: 30_000 });
  const [text, setText] = React.useState("");
  const [internal, setInternal] = React.useState(false);
  const [err, setErr] = React.useState("");
  React.useEffect(() => { setText(""); setInternal(false); setErr(""); }, [id]);

  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: [base] }); onChanged?.(); };
  const patch = useMutation({
    mutationFn: (b: Record<string, unknown>) => api.patch<{ item: WorkDetailData }>(`${base}/${id}`, b),
    onSuccess: (r) => { qc.setQueryData(key, r.item); qc.invalidateQueries({ queryKey: [base] }); onChanged?.(); toast.success("Updated"); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const send = useMutation({
    mutationFn: () => api.post(`${base}/${id}/comments`, { body: text, internal: admin ? internal : false }),
    onSuccess: () => { setText(""); setErr(""); refresh(); toast.success(internal ? "Internal note added" : "Reply sent"); },
    onError: (e) => { setErr(errMsg(e)); toast.error(errMsg(e)); },
  });

  const d = q.data;
  const canReply = admin || (d && d.status !== "CLOSED");
  return (
    <Drawer open={!!id} onClose={onClose} title={d ? d.code : "Details"}>
      {q.isLoading && <div className="space-y-3"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-20" /><Skeleton className="h-32" /></div>}
      {q.isError && <ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} />}
      {d && (
        <div className="space-y-6">
          <div>
            <h3 className="text-lg font-semibold leading-snug text-ink">{d.subject}</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge status={d.status} /><PriorityBadge p={d.priority} /><Badge tone="gray">{label(d.category)}</Badge><SlaBadge dueAt={d.dueAt} status={d.status} />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-muted">Raised by</dt><dd className="flex items-center gap-2 pt-0.5"><Avatar name={d.requester.name} size={22} />{d.requester.name}</dd></div>
              <div><dt className="text-xs text-muted">Assigned to</dt><dd className="flex items-center gap-2 pt-0.5">{d.assignee ? <><Avatar name={d.assignee.name} size={22} />{d.assignee.name}</> : <span className="flex items-center gap-1.5 text-muted"><UserRound className="h-4 w-4" aria-hidden />Not yet assigned</span>}</dd></div>
              <div><dt className="text-xs text-muted">Raised</dt><dd className="pt-0.5">{fmtDateTime(d.createdAt)}</dd></div>
              <div><dt className="text-xs text-muted">Target date</dt><dd className="pt-0.5">{fmtDate(d.dueAt)}</dd></div>
            </dl>
          </div>

          {admin && (
            <div className="grid gap-3 rounded-xl border border-line bg-surface2/50 p-4 sm:grid-cols-3">
              <Field label="Status"><Select value={d.status} disabled={patch.isPending} onChange={(e) => patch.mutate({ status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select></Field>
              <Field label="Priority"><Select value={d.priority} disabled={patch.isPending} onChange={(e) => patch.mutate({ priority: e.target.value })}>{PRIORITIES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select></Field>
              <Field label="Assignee"><Select value={d.assignee?.id ?? ""} disabled={patch.isPending} onChange={(e) => patch.mutate({ assigneeId: e.target.value || null })}><option value="">Unassigned</option>{staff?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            </div>
          )}

          <section aria-label="Description">
            <h4 className="mb-1.5 text-sm font-semibold">Description</h4>
            <p className="whitespace-pre-wrap rounded-xl bg-surface2/60 p-3.5 text-sm text-ink">{d.description}</p>
            {d.attachmentUrl && <a href={d.attachmentUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm text-brand hover:underline"><Paperclip className="h-4 w-4" aria-hidden />View attachment</a>}
          </section>

          <section aria-label="Status timeline">
            <h4 className="mb-3 text-sm font-semibold">Timeline</h4>
            <ol className="relative space-y-4 border-l border-line pl-5">
              {d.timeline.map((e, i) => (
                <li key={i} className="relative">
                  <span className={cn("absolute -left-[27px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-surface", i === d.timeline.length - 1 ? "text-brand" : "text-muted")}><Circle className="h-3 w-3 fill-current" aria-hidden /></span>
                  <p className="text-sm text-ink">{e.text}</p><p className="text-xs text-muted">{fmtDateTime(e.at)}</p>
                </li>
              ))}
              {isDone(d.status) && <li className="relative"><span className="absolute -left-[27px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-surface text-ok"><CheckCircle2 className="h-4 w-4" aria-hidden /></span><p className="text-sm font-medium text-ok">{label(d.status)}</p></li>}
            </ol>
          </section>

          <section aria-label="Conversation">
            <h4 className="mb-3 text-sm font-semibold">Conversation {d.comments.length > 0 && <span className="font-normal text-muted">({d.comments.length})</span>}</h4>
            {d.comments.length === 0 && <p className="rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted">No messages yet.</p>}
            <ul className="space-y-3">
              {d.comments.map((c) => (
                <li key={c.id} className={cn("rounded-xl border p-3", c.internal ? "border-amber-500/40 bg-amber-500/10" : c.mine ? "border-brand/30 bg-brand-soft" : "border-line bg-surface")}>
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Avatar name={c.author.name} size={20} /><span className="font-medium text-ink">{c.author.name}</span>
                    {c.staff && !c.internal && <Badge tone="brand">Support</Badge>}
                    {c.internal && <Badge tone="amber"><EyeOff className="h-3 w-3" aria-hidden />Internal note</Badge>}
                    <span title={fmtDateTime(c.createdAt)}>{timeAgo(c.createdAt)}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm text-ink">{c.body}</p>
                </li>
              ))}
            </ul>
            {canReply ? (
              <div className="mt-4 space-y-2">
                {admin && (
                  <div role="radiogroup" aria-label="Message type" className="inline-flex rounded-lg border border-line p-0.5 text-sm">
                    {[{ v: false, l: "Reply to requester" }, { v: true, l: "Internal note" }].map((o) => (
                      <button key={o.l} type="button" role="radio" aria-checked={internal === o.v} onClick={() => setInternal(o.v)}
                        className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors", internal === o.v ? (o.v ? "bg-amber-500/20 text-warn" : "bg-brand-soft text-brand") : "text-muted hover:text-ink")}>
                        {o.v && <Lock className="h-3.5 w-3.5" aria-hidden />}{o.l}
                      </button>
                    ))}
                  </div>
                )}
                <Field label={admin ? (internal ? "Internal note (not visible to the requester)" : "Reply") : "Add a reply"} error={err}>
                  <Textarea rows={3} value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} placeholder={internal ? "Visible to the support team only" : "Write your message"} />
                </Field>
                <div className="flex justify-end"><Button onClick={() => (text.trim() ? send.mutate() : setErr("Write a comment first."))} loading={send.isPending}><Send className="h-4 w-4" aria-hidden />{internal ? "Add note" : "Send"}</Button></div>
              </div>
            ) : <p className="mt-3 text-sm text-muted">This request is closed. Raise a new one if you need more help.</p>}
          </section>
        </div>
      )}
    </Drawer>
  );
}
