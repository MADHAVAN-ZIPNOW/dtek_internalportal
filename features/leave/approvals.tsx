"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, ClipboardCheck, FileText, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Field, Modal, PageHeader, Skeleton, StatusBadge, Tabs, Textarea } from "@/components/ui";
import { ApiError, api } from "@/lib/client";
import { fmtDateTime, timeAgo } from "@/lib/utils";
import { fmtDay, fmtRange, pl } from "./types";

type LeaveItem = { kind: "LEAVE"; id: string; employee: string; photoUrl: string; designation: string; type: string; color: string; startDate: string; endDate: string; days: number; halfDay: boolean; reason: string; attachmentUrl: string; createdAt: string; stage: string };
type RegItem = { kind: "REGULARIZATION"; id: string; employee: string; photoUrl: string; designation: string; date: string; checkIn: string; checkOut: string; reason: string; createdAt: string };
type Item = LeaveItem | RegItem;
type Data = { leave: LeaveItem[]; regularization: RegItem[]; history: { key: string; kind: string; employee: string; summary: string; decision: string; comment: string; at: string }[] };
const keyOf = (i: { kind: string; id: string }) => `${i.kind}:${i.id}`;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

export function ApprovalsView() {
  const qc = useQueryClient();
  const [tab, setTab] = React.useState<"pending" | "history">("pending");
  const [kind, setKind] = React.useState<"ALL" | "LEAVE" | "REGULARIZATION">("ALL");
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [decide, setDecide] = React.useState<{ items: Item[]; decision: "APPROVED" | "REJECTED" } | null>(null);
  const [comment, setComment] = React.useState("");
  const [err, setErr] = React.useState("");

  const q = useQuery({ queryKey: ["approvals"], queryFn: () => api.get<Data>("/api/approvals") });
  const all: Item[] = React.useMemo(() => [...(q.data?.leave ?? []), ...(q.data?.regularization ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [q.data]);
  const shown = all.filter((i) => kind === "ALL" || i.kind === kind);

  const run = useMutation({
    mutationFn: (v: { items: Item[]; decision: "APPROVED" | "REJECTED"; comment: string }) => api.post<{ done: number; failed: number; results: { ok: boolean; error?: string }[] }>("/api/approvals/decide", { items: v.items.map((i) => ({ kind: i.kind, id: i.id })), decision: v.decision, comment: v.comment }),
    onSuccess: (r, v) => {
      const verb = v.decision === "APPROVED" ? "approved" : "rejected";
      if (r.failed) toast.warning(`${r.done} ${verb}, ${r.failed} could not be processed: ${r.results.find((x) => !x.ok)?.error ?? ""}`);
      else toast.success(`${pl(r.done, "request")} ${verb}`);
      setDecide(null); setComment(""); setErr(""); setSel(new Set());
      for (const k of ["approvals", "team", "leave-overview", "leave-requests"]) qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e) => { setErr(e instanceof ApiError && e.fields?.comment ? e.fields.comment : errMsg(e)); },
  });

  const toggle = (i: Item) => setSel((s) => { const n = new Set(s); n.has(keyOf(i)) ? n.delete(keyOf(i)) : n.add(keyOf(i)); return n; });
  const allSel = shown.length > 0 && shown.every((i) => sel.has(keyOf(i)));
  const chosen = all.filter((i) => sel.has(keyOf(i)));
  const open = (items: Item[], decision: "APPROVED" | "REJECTED") => { setDecide({ items, decision }); setComment(""); setErr(""); };
  const submit = () => {
    if (!decide) return;
    if (decide.decision === "REJECTED" && comment.trim().length < 3) { setErr("Please give a reason when rejecting."); return; }
    run.mutate({ ...decide, comment: comment.trim() });
  };

  return (
    <div>
      <PageHeader title="Approvals" subtitle="Leave and attendance requests from your team waiting for your decision." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "pending", label: "Pending", count: all.length }, { id: "history", label: "My decisions" }]} />
      <div className="mt-5">
        {q.isLoading ? <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
          : q.isError ? <Card><ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /></Card>
          : tab === "pending" ? (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allSel} disabled={!shown.length} onChange={() => setSel(allSel ? new Set() : new Set(shown.map(keyOf)))} className="h-4 w-4 accent-[var(--color-brand,#6366f1)]" />Select all</label>
                  <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label="Request type">
                    {([["ALL", "All"], ["LEAVE", "Leave"], ["REGULARIZATION", "Attendance"]] as const).map(([v, l]) => <button key={v} aria-pressed={kind === v} onClick={() => setKind(v)} className={`rounded-md px-3 py-1 text-sm ${kind === v ? "bg-brand-soft text-brand" : "text-muted hover:text-ink"}`}>{l}</button>)}
                  </div>
                </div>
                {chosen.length > 0 && (
                  <div className="flex items-center gap-2" role="toolbar" aria-label="Bulk actions"><span className="text-sm text-muted">{chosen.length} selected</span>
                    <Button size="sm" onClick={() => open(chosen, "APPROVED")}><Check className="h-4 w-4" aria-hidden />Approve</Button>
                    <Button size="sm" variant="danger" onClick={() => open(chosen, "REJECTED")}><X className="h-4 w-4" aria-hidden />Reject</Button></div>
                )}
              </div>
              {shown.length === 0 ? <Card><EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title="You are all caught up" text="No requests are waiting for your decision." /></Card> : (
                <ul className="space-y-3">
                  {shown.map((i) => (
                    <li key={keyOf(i)}>
                      <Card className={`p-4 sm:p-5 ${sel.has(keyOf(i)) ? "border-brand/60 ring-1 ring-brand/30" : ""}`}>
                        <div className="flex flex-wrap items-start gap-4">
                          <input type="checkbox" checked={sel.has(keyOf(i))} onChange={() => toggle(i)} aria-label={`Select request from ${i.employee}`} className="mt-3 h-4 w-4 accent-[var(--color-brand,#6366f1)]" />
                          <Avatar name={i.employee} src={i.photoUrl} size={44} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-ink">{i.employee}</p><span className="text-xs text-muted">{i.designation}</span>
                              {i.kind === "LEAVE" ? <Badge tone="brand"><span className="h-2 w-2 rounded-full" style={{ background: i.color }} aria-hidden />{i.type}</Badge> : <Badge tone="blue">Attendance regularisation</Badge>}
                              {i.kind === "LEAVE" && i.stage.includes("HR") && <Badge tone="amber">{i.stage}</Badge>}</div>
                            {i.kind === "LEAVE" ? (
                              <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-ink"><span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-muted" aria-hidden />{fmtRange(i.startDate, i.endDate)}</span><span className="text-muted">{pl(i.days, "day")}{i.halfDay ? " (half day)" : ""}</span>
                                {i.attachmentUrl && <a href={i.attachmentUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-brand hover:underline"><Paperclip className="h-3.5 w-3.5" aria-hidden />Attachment</a>}</p>
                            ) : <p className="mt-1 text-sm text-ink">{fmtDay(i.date)}: <span className="font-medium">{i.checkIn} to {i.checkOut}</span></p>}
                            <p className="mt-1.5 text-sm text-muted">&ldquo;{i.reason}&rdquo;</p>
                            <p className="mt-1 text-xs text-muted">Requested {timeAgo(i.createdAt)}</p>
                          </div>
                          <div className="flex gap-2 sm:flex-col lg:flex-row">
                            <Button size="sm" onClick={() => open([i], "APPROVED")}><Check className="h-4 w-4" aria-hidden />Approve</Button>
                            <Button size="sm" variant="secondary" onClick={() => open([i], "REJECTED")}><X className="h-4 w-4" aria-hidden />Reject</Button>
                          </div>
                        </div>
                      </Card>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : q.data!.history.length === 0 ? <Card><EmptyState icon={<FileText className="h-6 w-6" />} title="No decisions yet" text="Requests you approve or reject will be listed here." /></Card> : (
            <Card><ul className="divide-y divide-line">
              {q.data!.history.map((h) => (
                <li key={h.key} className="flex flex-wrap items-start gap-3 px-5 py-4">
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium text-ink">{h.employee}</p><p className="text-sm text-muted">{h.summary}</p>{h.comment && <p className="mt-1 text-sm text-ink">&ldquo;{h.comment}&rdquo;</p>}</div>
                  <div className="text-right"><StatusBadge status={h.decision} /><p className="mt-1 text-xs text-muted">{fmtDateTime(h.at)}</p></div>
                </li>
              ))}
            </ul></Card>
          )}
      </div>

      <Modal open={!!decide} onClose={() => !run.isPending && setDecide(null)} title={decide ? `${decide.decision === "APPROVED" ? "Approve" : "Reject"} ${pl(decide.items.length, "request")}` : ""}
        footer={<><Button variant="secondary" onClick={() => setDecide(null)}>Cancel</Button><Button variant={decide?.decision === "REJECTED" ? "danger" : "primary"} loading={run.isPending} onClick={submit}>{decide?.decision === "APPROVED" ? "Approve" : "Reject"}</Button></>}>
        {decide && (
          <div className="space-y-3">
            <p className="text-sm text-muted">{decide.items.length === 1 ? `${decide.items[0]!.employee}'s request` : decide.items.map((i) => i.employee).join(", ")}</p>
            <Field label={decide.decision === "REJECTED" ? "Reason" : "Comment (optional)"} required={decide.decision === "REJECTED"} error={err}>
              <Textarea value={comment} maxLength={500} onChange={(e) => { setComment(e.target.value); setErr(""); }} placeholder={decide.decision === "REJECTED" ? "Tell the employee why" : "Add a note for the employee"} autoFocus />
            </Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
