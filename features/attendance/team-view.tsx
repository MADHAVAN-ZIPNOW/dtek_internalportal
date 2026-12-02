"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ClipboardCheck, UserCheck, Users } from "lucide-react";
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton, Stat, type Tone } from "@/components/ui";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { addDays, fromKey } from "@/features/leave/dates";
import { fmtRange, pl } from "@/features/leave/types";

type Status = "IN_OFFICE" | "WFH" | "ON_LEAVE" | "HOLIDAY" | "WEEKEND" | "NOT_IN_YET" | "CHECKED_OUT";
type TeamData = {
  date: string; month: { year: number; month: number };
  members: { id: string; userId: string; name: string; designation: string; department: string; photoUrl: string; status: Status; checkIn: string | null; summary: { present: number; wfh: number; leave: number; absent: number; avgHours: number } }[];
  totals: { present: number; wfh: number; leave: number; absent: number }; pending: { leave: number; regularization: number };
  leaves: { id: string; userId: string; name: string; type: string; color: string; status: string; startDate: string; endDate: string; days: number }[];
};
const STATUS: Record<Status, { label: string; tone: Tone }> = {
  IN_OFFICE: { label: "In office", tone: "green" }, WFH: { label: "Working from home", tone: "blue" }, ON_LEAVE: { label: "On leave", tone: "brand" }, HOLIDAY: { label: "Holiday", tone: "brand" },
  WEEKEND: { label: "Weekend", tone: "gray" }, NOT_IN_YET: { label: "Not in yet", tone: "amber" }, CHECKED_OUT: { label: "Checked out", tone: "gray" },
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const tm = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

export function TeamView() {
  const q = useQuery({ queryKey: ["team"], queryFn: () => api.get<TeamData>("/api/team"), refetchInterval: 60_000 });
  if (q.isError) return <div><PageHeader title="My team" /><Card><ErrorState message={q.error instanceof Error ? q.error.message : "Could not load your team."} onRetry={() => q.refetch()} /></Card></div>;
  const d = q.data;
  const days = d ? Array.from({ length: 30 }, (_, i) => addDays(d.date, i)) : [];
  const pending = d ? d.pending.leave + d.pending.regularization : 0;

  return (
    <div>
      <PageHeader title="My team" subtitle={d ? `${pl(d.members.length, "direct report")} · ${MONTHS[d.month.month - 1]} ${d.month.year}` : "Who is in, who is away, and what needs your attention."}
        actions={<Link href="/approvals"><Button variant={pending ? "primary" : "secondary"}><ClipboardCheck className="h-4 w-4" aria-hidden />Approvals{pending ? ` (${pending})` : ""}</Button></Link>} />
      {!d ? <div className="space-y-4" aria-busy="true"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div><Skeleton className="h-64 rounded-2xl" /></div>
        : d.members.length === 0 ? <Card><EmptyState icon={<Users className="h-6 w-6" />} title="No direct reports" text="People who report to you will appear here, with their attendance and leave." /></Card> : (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="In today" value={`${d.members.filter((m) => ["IN_OFFICE", "WFH", "CHECKED_OUT"].includes(m.status)).length}/${d.members.length}`} hint={`${d.members.filter((m) => m.status === "WFH").length} working from home`} icon={<UserCheck className="h-5 w-5" />} tone="green" />
              <Stat label="On leave today" value={d.members.filter((m) => m.status === "ON_LEAVE").length} icon={<CalendarDays className="h-5 w-5" />} tone="brand" />
              <Stat label="Pending approvals" value={pending} hint={`${d.pending.leave} leave, ${d.pending.regularization} attendance`} icon={<ClipboardCheck className="h-5 w-5" />} tone={pending ? "amber" : "gray"} />
              <Stat label="Team days present (month)" value={d.totals.present} hint={`${d.totals.wfh} WFH · ${d.totals.leave} leave · ${d.totals.absent} absent`} icon={<Users className="h-5 w-5" />} tone="blue" />
            </div>

            <Card>
              <CardHeader title="Team today" />
              <ul className="divide-y divide-line">
                {d.members.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-4 px-5 py-3.5">
                    <Avatar name={m.name} src={m.photoUrl} size={40} />
                    <div className="min-w-0 flex-1"><Link href={`/directory/${m.id}`} className="font-medium text-ink hover:text-brand">{m.name}</Link><p className="truncate text-xs text-muted">{m.designation}</p></div>
                    <div className="text-sm"><Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>{m.checkIn && <span className="ml-2 text-xs text-muted">since {tm(m.checkIn)}</span>}</div>
                    <dl className="grid w-full grid-cols-4 gap-2 text-center text-xs sm:w-auto sm:min-w-[260px]" aria-label={`${m.name} this month`}>
                      {([["Present", m.summary.present], ["WFH", m.summary.wfh], ["Leave", m.summary.leave], ["Absent", m.summary.absent]] as const).map(([l, v]) => <div key={l} className="rounded-lg bg-surface2 px-2 py-1.5"><dd className={cn("text-sm font-semibold", l === "Absent" && v > 0 && "text-bad")}>{v}</dd><dt className="text-muted">{l}</dt></div>)}
                    </dl>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader title="Leave calendar: next 30 days" subtitle="Solid bars are approved, striped bars are still pending" />
              <div className="overflow-x-auto p-5">
                <div className="min-w-[720px]">
                  <div className="grid gap-px" style={{ gridTemplateColumns: `140px repeat(30, minmax(0, 1fr))` }}>
                    <span />
                    {days.map((k) => { const wk = [0, 6].includes(fromKey(k).getUTCDay()); return <span key={k} className={cn("pb-1 text-center text-[10px]", wk ? "text-muted/50" : "text-muted")}>{Number(k.slice(8))}{k.slice(8) === "01" || k === d.date ? <><br />{MONTHS[Number(k.slice(5, 7)) - 1]!.slice(0, 3)}</> : null}</span>; })}
                    {d.members.map((m) => (
                      <React.Fragment key={m.id}>
                        <span className="flex h-8 items-center truncate pr-2 text-xs font-medium text-ink">{m.name}</span>
                        {days.map((k) => {
                          const l = d.leaves.find((x) => x.userId === m.userId && x.startDate <= k && x.endDate >= k);
                          const wk = [0, 6].includes(fromKey(k).getUTCDay());
                          return <span key={k} title={l ? `${m.name}: ${l.type} (${l.status.toLowerCase()}), ${fmtRange(l.startDate, l.endDate)}` : undefined} className={cn("h-8 border-b border-line/60", wk && "bg-surface2/60")}>
                            {l && <span className="block h-full w-full" style={l.status === "APPROVED" ? { background: l.color } : { background: `repeating-linear-gradient(45deg, ${l.color}99, ${l.color}99 4px, transparent 4px, transparent 8px)` }} />}</span>;
                        })}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
                {d.leaves.length === 0 && <p className="mt-3 text-sm text-muted">No one on your team has leave planned in the next 30 days.</p>}
              </div>
            </Card>
          </div>
        )}
    </div>
  );
}
