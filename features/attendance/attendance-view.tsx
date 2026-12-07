"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clock, Home, LogIn, LogOut, PencilLine, Building2 } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Skeleton, StatusBadge, Textarea } from "@/components/ui";
import { ApiError, api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { fromKey, todayKey } from "@/features/leave/dates";
import { fmtDay } from "@/features/leave/types";

export type DayStatus = "PRESENT" | "WFH" | "LEAVE" | "HOLIDAY" | "ABSENT" | "HALF_DAY" | "WEEKEND" | "FUTURE";
type Today = { date: string; serverTime: string; record: { kind: string; checkIn: string | null; checkOut: string | null; hours: number } | null; onLeave: string | null; holiday: string | null; weekend: boolean };
type Day = { date: string; status: DayStatus; checkIn: string | null; checkOut: string | null; hours: number; note: string };
type MonthData = { year: number; month: number; days: Day[]; summary: { present: number; wfh: number; leave: number; halfDay: number; absent: number; holidays: number; avgHours: number } };
type Reg = { id: string; date: string; checkIn: string; checkOut: string; reason: string; status: string; comment: string; decidedBy: string; createdAt: string };

export const STATUS_STYLE: Record<DayStatus, { label: string; cell: string; dot: string }> = {
  PRESENT: { label: "Present", cell: "bg-emerald-500/15 text-ok", dot: "bg-emerald-500" },
  WFH: { label: "Work from home", cell: "bg-sky-500/15 text-sky-600 dark:text-sky-400", dot: "bg-sky-500" },
  LEAVE: { label: "On leave", cell: "bg-violet-500/15 text-violet-600 dark:text-violet-400", dot: "bg-violet-500" },
  HOLIDAY: { label: "Holiday", cell: "bg-brand/15 text-brand", dot: "bg-brand" },
  ABSENT: { label: "Absent", cell: "bg-red-500/15 text-bad", dot: "bg-red-500" },
  HALF_DAY: { label: "Half day", cell: "bg-amber-500/15 text-warn", dot: "bg-amber-500" },
  WEEKEND: { label: "Weekend", cell: "text-muted/50", dot: "bg-line" },
  FUTURE: { label: "", cell: "text-ink", dot: "" },
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const IST = "Asia/Kolkata";
const tm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: IST }) : "–");
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

function ClockCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["att-today"], queryFn: () => api.get<Today>("/api/attendance/today"), refetchInterval: 60_000 });
  const [now, setNow] = React.useState<Date | null>(null);
  React.useEffect(() => { setNow(new Date()); const i = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(i); }, []);
  const done = () => { for (const k of ["att-today", "att-month", "team", "dashboard"]) qc.invalidateQueries({ queryKey: [k] }); };
  const inM = useMutation({ mutationFn: (wfh: boolean) => api.post("/api/attendance/check-in", { wfh }), onSuccess: () => { toast.success("Checked in. Have a productive day!"); done(); }, onError: (e) => toast.error(errMsg(e)) });
  const outM = useMutation({ mutationFn: () => api.post("/api/attendance/check-out"), onSuccess: () => { toast.success("Checked out. See you tomorrow!"); done(); }, onError: (e) => toast.error(errMsg(e)) });
  const t = q.data;
  const rec = t?.record;
  const working = !!rec?.checkIn && !rec.checkOut;
  const elapsed = rec?.checkIn ? ((rec.checkOut ? new Date(rec.checkOut) : now ?? new Date()).getTime() - new Date(rec.checkIn).getTime()) / 36e5 : 0;
  const hh = Math.floor(elapsed), mm = Math.floor((elapsed - hh) * 60);

  return (
    <Card className="overflow-hidden">
      <div className="bg-gradient-to-br from-brand/15 via-transparent to-transparent p-6">
        <p className="text-sm text-muted">{now ? now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: IST }) : " "}</p>
        <p className="mt-1 text-5xl font-semibold tabular-nums tracking-tight" aria-label="Current time" suppressHydrationWarning>{now ? now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true, timeZone: IST }) : "--:--:--"}</p>
        {q.isLoading ? <Skeleton className="mt-4 h-10 w-64" /> : q.isError ? <ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /> : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
              {t?.onLeave ? <Badge tone="brand">On approved leave: {t.onLeave}</Badge> : t?.holiday ? <Badge tone="brand">Holiday: {t.holiday}</Badge> : rec?.checkOut ? <Badge tone="green">Day complete</Badge> : working ? <Badge tone="green">{rec!.kind === "WFH" ? "Working from home" : "Checked in"}</Badge> : t?.weekend ? <Badge tone="gray">Weekend</Badge> : <Badge tone="amber">Not checked in yet</Badge>}
              {rec?.checkIn && <span className="text-muted">In {tm(rec.checkIn)}{rec.checkOut ? ` · Out ${tm(rec.checkOut)}` : ""} · {hh}h {String(mm).padStart(2, "0")}m</span>}
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              {!rec?.checkIn && <>
                <Button size="lg" onClick={() => inM.mutate(false)} loading={inM.isPending && inM.variables === false} disabled={inM.isPending || !!t?.onLeave}><LogIn className="h-5 w-5" aria-hidden />Check in</Button>
                <Button size="lg" variant="secondary" onClick={() => inM.mutate(true)} loading={inM.isPending && inM.variables === true} disabled={inM.isPending || !!t?.onLeave}><Home className="h-5 w-5" aria-hidden />Check in (WFH)</Button>
              </>}
              {working && <Button size="lg" variant="danger" onClick={() => outM.mutate()} loading={outM.isPending}><LogOut className="h-5 w-5" aria-hidden />Check out</Button>}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

function RegularizeModal({ open, onClose, date }: { open: boolean; onClose: () => void; date: string }) {
  const qc = useQueryClient();
  const [f, setF] = React.useState({ date, checkIn: "09:30", checkOut: "18:30", reason: "" });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  React.useEffect(() => { if (open) { setF((x) => ({ ...x, date, reason: "" })); setErrors({}); } }, [open, date]);
  const m = useMutation({
    mutationFn: () => api.post("/api/attendance/regularizations", f),
    onSuccess: () => { toast.success("Regularisation request sent to your manager"); qc.invalidateQueries({ queryKey: ["att-regs"] }); onClose(); },
    onError: (e) => { if (e instanceof ApiError) { setErrors(e.fields ?? { _: e.message }); if (!e.fields) toast.error(e.message); } },
  });
  const set = (k: keyof typeof f, v: string) => { setF({ ...f, [k]: v }); setErrors({ ...errors, [k]: "" }); };
  return (
    <Modal open={open} onClose={onClose} title="Request attendance regularisation"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Submit request</Button></>}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <div className="sm:col-span-2"><Field label="Date" required error={errors.date}><Input type="date" value={f.date} max={todayKey()} onChange={(e) => set("date", e.target.value)} /></Field></div>
        <Field label="Check-in time" required error={errors.checkIn}><Input type="time" value={f.checkIn} onChange={(e) => set("checkIn", e.target.value)} /></Field>
        <Field label="Check-out time" required error={errors.checkOut}><Input type="time" value={f.checkOut} onChange={(e) => set("checkOut", e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Reason" required error={errors.reason} hint="For example: forgot to check in, or a network outage."><Textarea value={f.reason} maxLength={400} onChange={(e) => set("reason", e.target.value)} /></Field></div>
        {errors._ && <p role="alert" className="text-sm text-bad sm:col-span-2">{errors._}</p>}
      </form>
    </Modal>
  );
}

export function AttendanceView() {
  const t = todayKey();
  const [ym, setYm] = React.useState({ y: Number(t.slice(0, 4)), m: Number(t.slice(5, 7)) });
  const [reg, setReg] = React.useState<{ open: boolean; date: string }>({ open: false, date: t });
  const [picked, setPicked] = React.useState<Day | null>(null);
  const mq = useQuery({ queryKey: ["att-month", ym.y, ym.m], queryFn: () => api.get<MonthData>(`/api/attendance/month?year=${ym.y}&month=${ym.m}`), placeholderData: (p) => p });
  const rq = useQuery({ queryKey: ["att-regs"], queryFn: () => api.get<{ items: Reg[] }>("/api/attendance/regularizations") });
  const shift = (d: number) => setYm((c) => { const n = c.y * 12 + (c.m - 1) + d; return { y: Math.floor(n / 12), m: (n % 12) + 1 }; });
  const atNow = ym.y === Number(t.slice(0, 4)) && ym.m === Number(t.slice(5, 7));
  const lead = mq.data ? (fromKey(mq.data.days[0]!.date).getUTCDay() + 6) % 7 : 0;
  const s = mq.data?.summary;

  return (
    <div>
      <PageHeader title="Attendance" subtitle="Check in, review your month and fix missed punches."
        actions={<><a href="/leave#apply-wfh"><Button variant="secondary"><Home className="h-4 w-4" aria-hidden />Request work from home</Button></a><Button variant="secondary" onClick={() => setReg({ open: true, date: t })}><PencilLine className="h-4 w-4" aria-hidden />Request regularisation</Button></>} />
      <div className="grid gap-5 xl:grid-cols-5">
        <div className="space-y-5 xl:col-span-2">
          <ClockCard />
          <Card>
            <CardHeader title="Regularisation requests" subtitle="Missed or wrong punches you asked to correct" />
            <div className="p-5 pt-3">
              {rq.isLoading ? <Skeleton className="h-16" /> : rq.isError ? <ErrorState message={errMsg(rq.error)} onRetry={() => rq.refetch()} /> : rq.data!.items.length === 0 ? <EmptyState icon={<Clock className="h-6 w-6" />} title="No requests" text="If you forgot to punch in or out, raise a regularisation." /> : (
                <ul className="space-y-2">
                  {rq.data!.items.slice(0, 8).map((r) => (
                    <li key={r.id} className="rounded-xl border border-line p-3">
                      <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium">{fmtDay(r.date)}</p><StatusBadge status={r.status} /></div>
                      <p className="text-xs text-muted">{r.checkIn} to {r.checkOut} · {r.reason}</p>
                      {r.comment && <p className="mt-1 text-xs text-ink">{r.decidedBy ? `${r.decidedBy}: ` : ""}&ldquo;{r.comment}&rdquo;</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>

        <Card className="xl:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
            <h2 className="text-[15px] font-semibold">{MONTHS[ym.m - 1]} {ym.y}</h2>
            <div className="flex items-center gap-1">
              <Button variant="secondary" size="icon" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></Button>
              <Button variant="secondary" size="sm" disabled={atNow} onClick={() => setYm({ y: Number(t.slice(0, 4)), m: Number(t.slice(5, 7)) })}>Today</Button>
              <Button variant="secondary" size="icon" aria-label="Next month" onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
          {mq.isError ? <ErrorState message={errMsg(mq.error)} onRetry={() => mq.refetch()} /> : !mq.data ? <div className="p-5"><Skeleton className="h-80 rounded-xl" /></div> : (
            <div className={cn("p-5", mq.isFetching && "opacity-70")}>
              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {([["Days present", s!.present], ["Work from home", s!.wfh], ["Leave", s!.leave], ["Avg. hours / day", s!.avgHours]] as const).map(([l, v]) => (
                  <div key={l} className="rounded-xl bg-surface2 p-3"><p className="text-xs text-muted">{l}</p><p className="text-2xl font-semibold">{v}</p></div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5 text-center text-xs text-muted" aria-hidden>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}</div>
              <div className="mt-1.5 grid grid-cols-7 gap-1.5" role="grid" aria-label={`Attendance for ${MONTHS[ym.m - 1]} ${ym.y}`}>
                {Array.from({ length: lead }).map((_, i) => <span key={"b" + i} />)}
                {mq.data.days.map((d) => {
                  const st = STATUS_STYLE[d.status];
                  return (
                    <button key={d.date} onClick={() => setPicked(d)} aria-label={`${fmtDay(d.date)}: ${st.label || "No record yet"}`}
                      className={cn("flex aspect-square flex-col items-center justify-center rounded-lg text-sm font-medium transition hover:ring-2 hover:ring-brand/40", st.cell, d.date === t && "ring-2 ring-brand")}>
                      {Number(d.date.slice(8))}
                      {st.dot && d.status !== "WEEKEND" && <span className={cn("mt-0.5 h-1 w-1 rounded-full", st.dot)} aria-hidden />}
                    </button>
                  );
                })}
              </div>
              <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted" aria-label="Legend">
                {(["PRESENT", "WFH", "LEAVE", "HALF_DAY", "HOLIDAY", "ABSENT"] as DayStatus[]).map((k) => <li key={k} className="flex items-center gap-1.5"><span className={cn("h-2.5 w-2.5 rounded-full", STATUS_STYLE[k].dot)} aria-hidden />{STATUS_STYLE[k].label}</li>)}
              </ul>
            </div>
          )}
        </Card>
      </div>

      <Modal open={!!picked} onClose={() => setPicked(null)} title={picked ? fmtDay(picked.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}
        footer={picked && picked.date <= t && !["HOLIDAY", "WEEKEND"].includes(picked.status) ? <Button variant="secondary" onClick={() => { setReg({ open: true, date: picked.date }); setPicked(null); }}><PencilLine className="h-4 w-4" aria-hidden />Regularise this day</Button> : undefined}>
        {picked && (
          <div className="space-y-3 text-sm">
            <p className="flex items-center gap-2"><Building2 className="h-4 w-4 text-muted" aria-hidden />Status: <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", STATUS_STYLE[picked.status].cell)}>{STATUS_STYLE[picked.status].label || "Not recorded yet"}</span></p>
            {picked.note && <p className="text-muted">{picked.note}</p>}
            {picked.checkIn && <p>Check-in {tm(picked.checkIn)} · Check-out {tm(picked.checkOut)}{picked.hours ? ` · ${picked.hours}h worked` : ""}</p>}
          </div>
        )}
      </Modal>
      <RegularizeModal open={reg.open} onClose={() => setReg({ ...reg, open: false })} date={reg.date} />
    </div>
  );
}
