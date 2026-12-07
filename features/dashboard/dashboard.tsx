"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bell, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, ClipboardCheck, Clock, FileText, LifeBuoy, MapPin, Pin, Receipt, UserPen, Wrench, Laptop, KeyRound, Wifi } from "lucide-react";
import { api } from "@/lib/client";
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { cn, fmtDate, fmtDateTime, timeAgo } from "@/lib/utils";

type Data = {
  me: { id: string; name: string; designation: string; department: string; location: string; manager: { id: string; name: string } | null; employeeCode: string };
  balances: { id: string; type: string; code: string; color: string; total: number; used: number; left: number }[];
  attendance: { dayOff?: string | null; today: { kind: string; checkIn: string | null; checkOut: string | null } | null; daysPresent: number; avgHours: number };
  holidays: { id: string; name: string; date: string; optional: boolean }[];
  events: { id: string; title: string; startsAt: string; location: string; optional: boolean; registered: boolean; going: number }[];
  announcements: { id: string; title: string; body: string; imageUrl: string; pinned: boolean; featured: boolean; publishAt: string }[];
  documents: { id: string; title: string; category: string; updatedAt: string; mandatory: boolean; version: number }[];
  mustAcknowledge: number; openTickets: number; openRequests: number;
  approvals: { leave: { id: string; name: string; type: string; startDate: string; endDate: string; days: number }[]; regularizations: number } | null;
  can: { itAdmin: boolean; hrAdmin: boolean };
};

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const QUICK = [
  { href: "/leave?tab=apply", label: "Apply leave", icon: CalendarPlus, tone: "from-indigo-500 to-violet-500" },
  { href: "/it-helpdesk?tab=raise", label: "Raise ticket", icon: LifeBuoy, tone: "from-sky-500 to-cyan-500" },
  { href: "/payroll", label: "View payslip", icon: Receipt, tone: "from-emerald-500 to-teal-500" },
  { href: "/profile", label: "Update profile", icon: UserPen, tone: "from-fuchsia-500 to-pink-500" },
];
const IT_SHORTCUTS = [
  { href: "/it-helpdesk?tab=catalog", label: "New laptop", icon: Laptop }, { href: "/it-helpdesk?tab=catalog", label: "VPN access", icon: Wifi },
  { href: "/it-helpdesk?tab=kb", label: "Reset password", icon: KeyRound }, { href: "/it-helpdesk?tab=raise", label: "Fix a problem", icon: Wrench },
];

function Carousel({ items }: { items: Data["announcements"] }) {
  const [i, setI] = React.useState(0);
  const [pause, setPause] = React.useState(false);
  React.useEffect(() => {
    if (pause || items.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % items.length), 6000);
    return () => clearInterval(t);
  }, [pause, items.length]);
  if (!items.length) return <Card><EmptyState title="No announcements right now" text="New company news will appear here." /></Card>;
  const a = items[i % items.length]!;
  return (
    <Card className="relative overflow-hidden" onMouseEnter={() => setPause(true)} onMouseLeave={() => setPause(false)}>
      <div className="p-6 text-white sm:p-8" style={{ background: "linear-gradient(135deg, var(--brand-strong), var(--brand) 55%, color-mix(in srgb, var(--brand) 55%, #c026d3))" }}>
        <div className="flex items-center gap-2 text-xs font-medium text-white/80">{a.pinned && <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5"><Pin className="h-3 w-3" />Pinned</span>}<span>{timeAgo(a.publishAt)}</span></div>
        <h2 className="mt-3 max-w-2xl text-2xl font-semibold leading-snug tracking-tight sm:text-3xl">{a.title}</h2>
        <p className="mt-2 line-clamp-2 max-w-2xl text-sm text-white/85">{a.body}</p>
        <div className="mt-5 flex items-center justify-between">
          <Link href="/announcements" className="rounded-lg bg-white/20 px-4 py-2 text-sm font-medium backdrop-blur hover:bg-white/30">Read more</Link>
          <div className="flex items-center gap-1" role="group" aria-label="Announcement controls">
            <button onClick={() => setI((i - 1 + items.length) % items.length)} aria-label="Previous announcement" className="rounded-full p-1.5 hover:bg-white/20"><ChevronLeft className="h-5 w-5" /></button>
            {items.map((_, k) => <button key={k} onClick={() => setI(k)} aria-label={`Announcement ${k + 1}`} aria-current={k === i} className={cn("h-1.5 rounded-full transition-all", k === i ? "w-6 bg-white" : "w-1.5 bg-white/50")} />)}
            <button onClick={() => setI((i + 1) % items.length)} aria-label="Next announcement" className="rounded-full p-1.5 hover:bg-white/20"><ChevronRight className="h-5 w-5" /></button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function Skeletons() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading your dashboard">
      <Skeleton className="h-24" /><div className="grid gap-4 sm:grid-cols-4"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
      <div className="grid gap-6 lg:grid-cols-3"><Skeleton className="h-64 lg:col-span-2" /><Skeleton className="h-64" /></div>
    </div>
  );
}

export function Dashboard() {
  const { data, error, refetch, isLoading } = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<Data>("/api/dashboard"), refetchOnMount: "always" });
  if (isLoading) return <Skeletons />;
  if (error || !data) return <ErrorState message={error instanceof Error ? error.message : "Could not load your dashboard."} onRetry={() => refetch()} />;
  const first = data.me.name.split(" ")[0];
  const t = data.attendance.today;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={data.me.name} size={56} />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{greeting()}, {first} 👋</h1>
            <p className="text-sm text-muted">{data.me.designation} · {data.me.department} · {data.me.location}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm shadow-card">
          <Clock className="h-4 w-4 text-brand" />
          {t?.checkIn ? <span>Checked in at <b>{new Date(t.checkIn).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</b>{t.checkOut ? ` · out ${new Date(t.checkOut).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}</span> : data.attendance.dayOff ? <span>{data.attendance.dayOff}</span> : <span>You have not checked in today</span>}
          <Link href="/attendance" className="ml-2 font-medium text-brand hover:underline">{t?.checkIn && !t.checkOut ? "Check out" : t?.checkIn || data.attendance.dayOff ? "View" : "Check in"}</Link>
        </div>
      </div>

      {data.mustAcknowledge > 0 && (
        <Link href="/documents?tab=acknowledge" className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-3 text-sm">
          <span className="flex items-center gap-2 font-medium text-warn"><Bell className="h-4 w-4" />{data.mustAcknowledge} polic{data.mustAcknowledge === 1 ? "y needs" : "ies need"} your acknowledgement</span><span className="font-medium text-warn">Review →</span>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {QUICK.map((q) => (
          <Link key={q.label} href={q.href} className="group flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card transition-all hover:-translate-y-0.5 hover:border-brand/40">
            <span className={cn("flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br text-white", q.tone)}><q.icon className="h-5 w-5" /></span>
            <span className="text-sm font-semibold">{q.label}</span>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Carousel items={data.announcements} />

          <Card>
            <CardHeader title="Leave balance" subtitle="Remaining days this year" action={<Link href="/leave" className="text-sm font-medium text-brand hover:underline">Manage</Link>} />
            <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
              {data.balances.map((b) => {
                const pct = b.total ? Math.round((b.left / b.total) * 100) : 0;
                return (
                  <div key={b.id} className="rounded-xl border border-line p-3.5">
                    <p className="truncate text-xs text-muted">{b.type}</p>
                    <p className="mt-1 text-2xl font-semibold">{b.left}<span className="text-sm font-normal text-muted"> / {b.total}</span></p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${b.type} remaining`}><div className="h-full rounded-full" style={{ width: `${pct}%`, background: b.color }} /></div>
                  </div>
                );
              })}
              {!data.balances.length && <p className="col-span-full text-sm text-muted">No leave balances set up yet.</p>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Recent documents & policies" action={<Link href="/documents" className="text-sm font-medium text-brand hover:underline">Library</Link>} />
            <ul className="p-2">
              {data.documents.map((d) => (
                <li key={d.id}><Link href={`/documents/${d.id}`} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-surface2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-soft text-brand"><FileText className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{d.title}</span><span className="text-xs text-muted">{d.category} · v{d.version} · updated {timeAgo(d.updatedAt)}</span></span>
                  {d.mandatory && <Badge tone="amber">Mandatory</Badge>}
                </Link></li>
              ))}
              {!data.documents.length && <EmptyState title="No documents yet" />}
            </ul>
          </Card>
        </div>

        <div className="space-y-6">
          {data.approvals && (
            <Card>
              <CardHeader title="Pending approvals" action={<Link href="/approvals" className="text-sm font-medium text-brand hover:underline">Open</Link>} />
              <div className="p-3">
                {!data.approvals.leave.length && !data.approvals.regularizations ? <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title="Nothing waiting for you" text="Your team's requests will show here." /> : (
                  <ul className="space-y-1">
                    {data.approvals.leave.map((l) => (
                      <li key={l.id}><Link href="/approvals" className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 hover:bg-surface2">
                        <span className="min-w-0"><span className="block truncate text-sm font-medium">{l.name}</span><span className="text-xs text-muted">{l.type} · {l.days} day{l.days === 1 ? "" : "s"} · {fmtDate(l.startDate, "dd MMM")}</span></span><Badge tone="amber">Pending</Badge>
                      </Link></li>
                    ))}
                    {data.approvals.regularizations > 0 && <li className="px-3 py-2 text-xs text-muted">+ {data.approvals.regularizations} attendance regularisation request{data.approvals.regularizations === 1 ? "" : "s"}</li>}
                  </ul>
                )}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="This month" />
            <div className="grid grid-cols-2 gap-3 p-5">
              <div className="rounded-xl bg-surface2 p-3"><p className="text-xs text-muted">Days present</p><p className="mt-1 text-2xl font-semibold">{data.attendance.daysPresent}</p></div>
              <div className="rounded-xl bg-surface2 p-3"><p className="text-xs text-muted">Avg hours / day</p><p className="mt-1 text-2xl font-semibold">{data.attendance.avgHours || "–"}</p></div>
              <Link href="/it-helpdesk" className="rounded-xl bg-surface2 p-3 hover:bg-brand-soft"><p className="text-xs text-muted">Open IT tickets</p><p className="mt-1 text-2xl font-semibold">{data.openTickets}</p></Link>
              <Link href="/hr-requests" className="rounded-xl bg-surface2 p-3 hover:bg-brand-soft"><p className="text-xs text-muted">Open HR requests</p><p className="mt-1 text-2xl font-semibold">{data.openRequests}</p></Link>
            </div>
          </Card>

          <Card>
            <CardHeader title="Upcoming holidays" action={<Link href="/leave?tab=holidays" className="text-sm font-medium text-brand hover:underline">Calendar</Link>} />
            <ul className="space-y-1 p-3">
              {data.holidays.map((h) => (
                <li key={h.id} className="flex items-center gap-3 rounded-xl px-3 py-2">
                  <span className="flex h-11 w-11 flex-col items-center justify-center rounded-xl bg-brand-soft text-brand"><span className="text-[10px] font-semibold uppercase leading-none">{fmtDate(h.date, "MMM")}</span><span className="text-base font-bold leading-tight">{fmtDate(h.date, "d")}</span></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{h.name}</span><span className="text-xs text-muted">{fmtDate(h.date, "EEEE")}</span></span>
                  {h.optional && <Badge>Optional</Badge>}
                </li>
              ))}
              {!data.holidays.length && <EmptyState icon={<CalendarDays className="h-6 w-6" />} title="No more holidays this year" />}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Company events" action={<Link href="/events" className="text-sm font-medium text-brand hover:underline">All events</Link>} />
            <ul className="space-y-1 p-3">
              {data.events.map((e) => (
                <li key={e.id}><Link href="/events" className="block rounded-xl px-3 py-2 hover:bg-surface2">
                  <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{e.title}</span>{e.registered && <Badge tone="green">Going</Badge>}</span>
                  <span className="mt-0.5 flex items-center gap-2 text-xs text-muted"><CalendarDays className="h-3 w-3" />{fmtDateTime(e.startsAt)}</span>
                  {e.location && <span className="flex items-center gap-2 text-xs text-muted"><MapPin className="h-3 w-3" />{e.location}</span>}
                </Link></li>
              ))}
              {!data.events.length && <EmptyState title="No upcoming events" />}
            </ul>
          </Card>

          <Card>
            <CardHeader title="IT service shortcuts" />
            <div className="grid grid-cols-2 gap-2 p-4">
              {IT_SHORTCUTS.map((s) => <Link key={s.label} href={s.href} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm font-medium hover:border-brand/40 hover:bg-surface2"><s.icon className="h-4 w-4 text-brand" />{s.label}</Link>)}
            </div>
          </Card>
        </div>
      </div>
      <div className="flex justify-center"><Button variant="ghost" size="sm" onClick={() => { const e = new KeyboardEvent("keydown", { key: "k", ctrlKey: true }); window.dispatchEvent(e); }}>Press Ctrl K to search everything</Button></div>
    </div>
  );
}
