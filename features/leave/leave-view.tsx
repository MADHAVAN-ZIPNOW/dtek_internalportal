"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, CalendarDays, CalendarPlus, CheckCircle2, Clock, FileText, Home, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card, CardHeader, Confirm, Drawer, EmptyState, ErrorState, PageHeader, Skeleton, StatusBadge, Tabs } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api } from "@/lib/client";
import { fmtDateTime } from "@/lib/utils";
import { todayKey } from "./dates";
import { ApplyForm } from "./apply-form";
import { HolidaysTab } from "./holidays-tab";
import { LeaveCalendarTab } from "./leave-calendar-tab";
import { type MyRequest, type Overview, fmtRange, pl } from "./types";

type Tab = "overview" | "apply" | "history" | "holidays" | "whos-on-leave";
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

function BalanceCard({ b }: { b: Overview["balances"][number] }) {
  const pct = b.total ? Math.min(100, ((b.used + b.pending) / b.total) * 100) : 0;
  const usedPct = b.total ? Math.min(100, (b.used / b.total) * 100) : 0;
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: b.color }} aria-hidden /><h3 className="text-sm font-medium text-ink">{b.name}</h3></div>
        <span className="text-xs text-muted">{b.code}</span>
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight">{b.available}<span className="ml-1 text-sm font-normal text-muted">of {b.total} left</span></p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-label={`${b.name} used`} aria-valuemin={0} aria-valuemax={b.total} aria-valuenow={b.used}>
        <div className="relative h-full" style={{ width: `${pct}%`, background: b.color, opacity: 0.35 }}><div className="absolute inset-y-0 left-0" style={{ width: pct ? `${(usedPct / pct) * 100}%` : 0, background: b.color, opacity: 1 }} /></div>
      </div>
      <p className="mt-2 text-xs text-muted">{b.used} used{b.pending ? ` · ${b.pending} pending` : ""}</p>
    </Card>
  );
}

export function Timeline({ r }: { r: MyRequest }) {
  const steps: { icon: React.ReactNode; title: string; sub: string; text?: string }[] = [
    { icon: <CalendarPlus className="h-4 w-4 text-brand" />, title: "Request submitted", sub: fmtDateTime(r.createdAt) },
    ...r.approvals.map((a) => ({
      icon: a.decision === "APPROVED" ? <CheckCircle2 className="h-4 w-4 text-ok" /> : <XCircle className="h-4 w-4 text-bad" />,
      title: `${a.decision === "APPROVED" ? "Approved" : "Rejected"} by ${a.approver}`, sub: fmtDateTime(a.decidedAt), text: a.comment,
    })),
  ];
  if (r.status === "CANCELLED") steps.push({ icon: <XCircle className="h-4 w-4 text-muted" />, title: "Cancelled by you", sub: fmtDateTime(r.updatedAt) });
  if (r.status === "PENDING") steps.push({ icon: <Clock className="h-4 w-4 text-warn" />, title: r.approvals.length ? "Awaiting final HR approval" : "Awaiting manager decision", sub: "In progress" });
  return (
    <ol className="relative space-y-5 border-l border-line pl-6">
      {steps.map((s, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-[34px] flex h-5 w-5 items-center justify-center rounded-full bg-surface ring-4 ring-surface">{s.icon}</span>
          <p className="text-sm font-medium text-ink">{s.title}</p><p className="text-xs text-muted">{s.sub}</p>
          {s.text && <p className="mt-1.5 rounded-lg bg-surface2 px-3 py-2 text-sm text-ink">&ldquo;{s.text}&rdquo;</p>}
        </li>
      ))}
    </ol>
  );
}

export function LeaveView() {
  const qc = useQueryClient();
  const [tab, setTab] = React.useState<Tab>("overview");
  const [wfh, setWfh] = React.useState(false);
  const [open, setOpen] = React.useState<MyRequest | null>(null);
  const [toCancel, setToCancel] = React.useState<MyRequest | null>(null);

  React.useEffect(() => {
    const raw = window.location.hash.replace("#", "");
    const h = (raw === "apply-wfh" ? "apply" : raw) as Tab;
    if (raw === "apply-wfh") setWfh(true);
    if (["overview", "apply", "history", "holidays", "whos-on-leave"].includes(h)) setTab(h);
  }, []);
  const go = (t: Tab) => { setTab(t); history.replaceState(null, "", `#${t}`); };

  const ov = useQuery({ queryKey: ["leave-overview"], queryFn: () => api.get<Overview>("/api/leave/overview") });
  const rq = useQuery({ queryKey: ["leave-requests"], queryFn: () => api.get<{ items: MyRequest[] }>("/api/leave/requests") });

  const cancel = useMutation({
    mutationFn: (id: string) => api.post(`/api/leave/requests/${id}/cancel`),
    onSuccess: () => { toast.success("Leave request cancelled"); setToCancel(null); setOpen(null); for (const k of ["leave-overview", "leave-requests", "team"]) qc.invalidateQueries({ queryKey: [k] }); },
    onError: (e) => { toast.error(errMsg(e)); setToCancel(null); },
  });

  const t = todayKey();
  const items = rq.data?.items ?? [];
  const upcoming = items.filter((r) => r.status === "APPROVED" && r.endDate >= t).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const pending = items.filter((r) => r.status === "PENDING");
  const canCancel = (r: MyRequest) => r.status === "PENDING" || (r.status === "APPROVED" && r.startDate > t);

  const cols: Column<MyRequest>[] = [
    { key: "type", header: "Type", sortValue: (r) => r.type, cell: (r) => <span className="flex items-center gap-2 font-medium"><span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} aria-hidden />{r.type}</span> },
    { key: "dates", header: "Dates", sortValue: (r) => r.startDate, cell: (r) => <span>{fmtRange(r.startDate, r.endDate)}{r.halfDay && <span className="ml-1 text-xs text-muted">(half day)</span>}</span>, csv: (r) => `${r.startDate} to ${r.endDate}` },
    { key: "days", header: "Days", sortValue: (r) => r.days, cell: (r) => r.days },
    { key: "reason", header: "Reason", hideOnMobile: true, cell: (r) => <span className="line-clamp-1 max-w-[260px] text-muted">{r.reason}</span> },
    { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusBadge status={r.status} /> },
    { key: "createdAt", header: "Applied", hideOnMobile: true, sortValue: (r) => r.createdAt, cell: (r) => <span className="text-muted">{fmtDateTime(r.createdAt)}</span>, csv: (r) => r.createdAt },
    { key: "act", header: "", cell: (r) => canCancel(r) ? <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setToCancel(r); }}>Cancel</Button> : null, csv: () => "" },
  ];

  return (
    <div>
      <PageHeader title="Leave" subtitle="Your balances, requests, the company holiday calendar and who is away."
        actions={tab !== "apply" && <><Button variant="secondary" onClick={() => { setWfh(true); go("apply"); }}><Home className="h-4 w-4" aria-hidden />Work from home</Button><Button onClick={() => { setWfh(false); go("apply"); }}><CalendarPlus className="h-4 w-4" aria-hidden />Apply for leave</Button></>} />
      <Tabs<Tab> value={tab} onChange={go} tabs={[{ id: "overview", label: "Overview" }, { id: "apply", label: "Apply" }, { id: "history", label: "History", count: items.length || undefined }, { id: "holidays", label: "Holidays" }, { id: "whos-on-leave", label: "Who's on leave" }]} />
      <div className="mt-6">
        {tab === "overview" && (
          ov.isError ? <Card><ErrorState message={errMsg(ov.error)} onRetry={() => ov.refetch()} /></Card> : (
            <div className="space-y-6">
              <section aria-label="Leave balances">
                <h2 className="mb-3 text-sm font-semibold text-muted">Balances for {ov.data?.year ?? todayKey().slice(0, 4)}</h2>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {ov.isLoading ? Array.from({ length: 3 }).map((_, i) => <Card key={i} className="space-y-3 p-5"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-8 w-2/3" /><Skeleton className="h-2" /></Card>)
                    : ov.data!.balances.map((b) => <BalanceCard key={b.id} b={b} />)}
                </div>
              </section>
              <div className="grid gap-5 lg:grid-cols-2">
                <Card>
                  <CardHeader title="Upcoming leave" />
                  <div className="p-5 pt-3">
                    {rq.isLoading ? <Skeleton className="h-16" /> : upcoming.length === 0 ? <EmptyState icon={<CalendarClock className="h-6 w-6" />} title="No upcoming leave" text="Approved leave will show up here." action={<Button variant="secondary" onClick={() => go("apply")}>Plan some time off</Button>} /> : (
                      <ul className="space-y-2">{upcoming.slice(0, 5).map((r) => <li key={r.id}><button onClick={() => setOpen(r)} className="flex w-full items-center gap-3 rounded-xl border border-line p-3 text-left hover:bg-surface2"><span className="h-8 w-1.5 rounded-full" style={{ background: r.color }} aria-hidden /><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{r.type}</span><span className="block text-xs text-muted">{fmtRange(r.startDate, r.endDate)}</span></span><span className="text-sm text-muted">{pl(r.days, "day")}</span></button></li>)}</ul>
                    )}
                  </div>
                </Card>
                <Card>
                  <CardHeader title="Waiting for a decision" />
                  <div className="p-5 pt-3">
                    {rq.isLoading ? <Skeleton className="h-16" /> : pending.length === 0 ? <EmptyState icon={<CheckCircle2 className="h-6 w-6" />} title="Nothing pending" text="Requests awaiting approval will appear here." /> : (
                      <ul className="space-y-2">{pending.map((r) => <li key={r.id}><button onClick={() => setOpen(r)} className="flex w-full items-center gap-3 rounded-xl border border-line p-3 text-left hover:bg-surface2"><span className="h-8 w-1.5 rounded-full" style={{ background: r.color }} aria-hidden /><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{r.type}</span><span className="block text-xs text-muted">{fmtRange(r.startDate, r.endDate)}</span></span><Badge tone="amber">Pending</Badge></button></li>)}</ul>
                    )}
                  </div>
                </Card>
              </div>
            </div>
          )
        )}

        {tab === "apply" && (ov.isLoading ? <Skeleton className="h-96 rounded-2xl" /> : ov.isError || !ov.data ? <Card><ErrorState message={errMsg(ov.error)} onRetry={() => ov.refetch()} /></Card> : <ApplyForm overview={ov.data} preferWfh={wfh} onDone={() => { setWfh(false); go("history"); }} />)}

        {tab === "history" && (
          <DataTable<MyRequest> rows={rq.data?.items} columns={cols} loading={rq.isLoading} error={rq.isError ? errMsg(rq.error) : null} onRetry={() => rq.refetch()}
            searchText={(r) => `${r.type} ${r.reason} ${r.startDate}`} exportName="my-leave-history" onRowClick={setOpen}
            filters={[{ label: "Status", options: ["PENDING", "APPROVED", "REJECTED", "CANCELLED"].map((s) => ({ value: s, label: s[0] + s.slice(1).toLowerCase() })), test: (r, v) => r.status === v }]}
            empty={{ title: "No leave requests yet", text: "When you apply for leave it will be tracked here.", action: <Button onClick={() => go("apply")}>Apply for leave</Button> }} />
        )}

        {tab === "holidays" && <HolidaysTab />}
        {tab === "whos-on-leave" && <LeaveCalendarTab />}
      </div>

      <Drawer open={!!open} onClose={() => setOpen(null)} title="Leave request"
        footer={open && canCancel(open) ? <Button variant="danger" onClick={() => setToCancel(open)}>Cancel request</Button> : undefined}>
        {open && (
          <div className="space-y-6">
            <div>
              <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-lg font-semibold"><span className="h-3 w-3 rounded-full" style={{ background: open.color }} aria-hidden />{open.type}</h3><StatusBadge status={open.status} /></div>
              <p className="mt-1 flex items-center gap-2 text-sm text-muted"><CalendarDays className="h-4 w-4" aria-hidden />{fmtRange(open.startDate, open.endDate)} · {pl(open.days, "day")}{open.halfDay ? " (half day)" : ""}</p>
            </div>
            <div><p className="text-xs font-medium text-muted">Reason</p><p className="mt-1 text-sm">{open.reason}</p></div>
            {open.attachmentUrl && <a href={open.attachmentUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm text-brand hover:underline"><FileText className="h-4 w-4" aria-hidden />View attachment</a>}
            <div><p className="mb-3 text-xs font-medium text-muted">Status timeline</p><Timeline r={open} /></div>
          </div>
        )}
      </Drawer>
      <Confirm open={!!toCancel} onClose={() => setToCancel(null)} danger busy={cancel.isPending} title="Cancel this request?"
        text={toCancel ? `Your ${toCancel.type} request for ${fmtRange(toCancel.startDate, toCancel.endDate)} will be cancelled${toCancel.status === "APPROVED" ? " and the days returned to your balance" : ""}.` : ""}
        onConfirm={() => toCancel && cancel.mutate(toCancel.id)} />
    </div>
  );
}

