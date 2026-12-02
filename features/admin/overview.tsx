"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Briefcase, CalendarClock, Inbox, LifeBuoy, UserCheck, UserMinus, UserPlus, Users, ArrowRight } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton, Stat } from "@/components/ui";
import { api } from "@/lib/client";
import { useUser } from "@/components/providers";
import { can } from "@/lib/rbac";
import { timeAgo } from "@/lib/utils";

type Pt = { name: string; value: number };
type Report = {
  sections: { hr: boolean; it: boolean };
  kpis: Partial<Record<"headcount" | "active" | "onNotice" | "openRequests" | "pendingLeave" | "newJoiners" | "openTickets", number>>;
  byDepartment?: Pt[]; byLocation?: Pt[];
  leaveTrend?: { month: string; requests: number; days: number }[];
  requestStatus?: Record<string, string | number>[];
  ticketVolume?: { month: string; tickets: number }[];
  ticketStatus?: Record<string, string | number>[];
  recentAudit?: { id: string; at: string; action: string; entity: string; detail: string; actor: string }[];
};

const COLORS = ["#6366f1", "#06b6d4", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#ec4899", "#64748b"];
const STATUS_COLORS: Record<string, string> = { OPEN: "#0ea5e9", IN_PROGRESS: "#6366f1", ON_HOLD: "#f59e0b", RESOLVED: "#10b981", CLOSED: "#94a3b8" };
const tip = { contentStyle: { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, fontSize: 12, color: "var(--text)" }, cursor: { fill: "var(--surface-2)", opacity: 0.5 } };
const axis = { stroke: "var(--muted)", fontSize: 12, tickLine: false, axisLine: false } as const;

function ChartCard({ title, subtitle, children, empty }: { title: string; subtitle?: string; children: React.ReactNode; empty?: boolean }) {
  return (
    <Card className="pb-4">
      <CardHeader title={title} subtitle={subtitle} />
      <div className="mt-3 h-64 px-3">{empty ? <EmptyState title="No data yet" /> : children}</div>
    </Card>
  );
}

function StackedBars({ data }: { data: Record<string, string | number>[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ left: -16, right: 8 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="name" {...axis} /><YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tip} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(v) => String(v).replace(/_/g, " ").toLowerCase()} />
        {Object.keys(STATUS_COLORS).map((s) => <Bar key={s} dataKey={s} name={s} stackId="a" fill={STATUS_COLORS[s]} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function AdminOverview() {
  const user = useUser();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["admin-reports"], queryFn: () => api.get<Report>("/api/admin/reports") });
  const k = data?.kpis ?? {};
  const links = [
    { href: "/admin/employees", label: "Manage employees", need: "employees.manage" as const },
    { href: "/admin/org", label: "Departments & locations", need: "employees.manage" as const },
    { href: "/admin/audit", label: "Audit log", need: "audit.view" as const },
    { href: "/admin/roles", label: "Roles & permissions", need: "roles.manage" as const },
    { href: "/admin/settings", label: "System settings", need: "settings.manage" as const },
  ].filter((l) => can(user.roles, l.need));

  return (
    <div>
      <PageHeader title="Overview & reports" subtitle="A live picture of people, requests and activity across Nexora." />
      {error ? <Card><ErrorState message={(error as Error).message} onRetry={() => refetch()} /></Card> : isLoading || !data ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
          <div className="grid gap-4 lg:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}</div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {data.sections.hr && <>
              <Stat label="Headcount" value={k.headcount} hint="Active and on notice" icon={<Users className="h-5 w-5" />} />
              <Stat label="Active" value={k.active} icon={<UserCheck className="h-5 w-5" />} tone="green" />
              <Stat label="On notice" value={k.onNotice} icon={<UserMinus className="h-5 w-5" />} tone="amber" />
              <Stat label="New joiners this month" value={k.newJoiners} icon={<UserPlus className="h-5 w-5" />} tone="blue" />
              <Stat label="Open HR requests" value={k.openRequests} icon={<Inbox className="h-5 w-5" />} tone="brand" />
              <Stat label="Pending leave" value={k.pendingLeave} hint="Waiting for approval" icon={<CalendarClock className="h-5 w-5" />} tone="amber" />
            </>}
            {data.sections.it && <Stat label="Open IT tickets" value={k.openTickets} icon={<LifeBuoy className="h-5 w-5" />} tone="red" />}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {data.sections.hr && <>
              <ChartCard title="Headcount by department" empty={!data.byDepartment?.length}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byDepartment} margin={{ left: -16, right: 8 }}>
                    <CartesianGrid vertical={false} stroke="var(--line)" />
                    <XAxis dataKey="name" {...axis} interval={0} tickFormatter={(v: string) => (v.length > 9 ? v.slice(0, 8) + "…" : v)} /><YAxis allowDecimals={false} {...axis} />
                    <Tooltip {...tip} /><Bar dataKey="value" name="People" fill="#6366f1" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Headcount by location" empty={!data.byLocation?.length}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data.byLocation} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="80%" paddingAngle={2} stroke="none">
                      {data.byLocation?.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip {...tip} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Leave trend" subtitle="Requests and days by start month, last 6 months">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.leaveTrend} margin={{ left: -16, right: 8 }}>
                    <defs><linearGradient id="lt" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} /><stop offset="100%" stopColor="#6366f1" stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid vertical={false} stroke="var(--line)" />
                    <XAxis dataKey="month" {...axis} /><YAxis allowDecimals={false} {...axis} />
                    <Tooltip {...tip} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                    <Area type="monotone" dataKey="days" name="Days" stroke="#6366f1" strokeWidth={2} fill="url(#lt)" />
                    <Area type="monotone" dataKey="requests" name="Requests" stroke="#06b6d4" strokeWidth={2} fill="none" />
                  </AreaChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="HR requests by category" subtitle="Stacked by status" empty={!data.requestStatus?.length}><StackedBars data={data.requestStatus ?? []} /></ChartCard>
            </>}
            {data.sections.it && <>
              <ChartCard title="IT ticket volume" subtitle="Tickets raised per month, last 6 months">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.ticketVolume} margin={{ left: -16, right: 8 }}>
                    <CartesianGrid vertical={false} stroke="var(--line)" />
                    <XAxis dataKey="month" {...axis} /><YAxis allowDecimals={false} {...axis} />
                    <Tooltip {...tip} /><Line type="monotone" dataKey="tickets" name="Tickets" stroke="#ef4444" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="IT tickets by category" subtitle="Stacked by status" empty={!data.ticketStatus?.length}><StackedBars data={data.ticketStatus ?? []} /></ChartCard>
            </>}
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {data.recentAudit && (
              <Card className="lg:col-span-2">
                <CardHeader title="Recent activity" action={<Link href="/admin/audit" className="text-sm font-medium text-brand hover:underline">View all</Link>} />
                <ul className="mt-3 divide-y divide-line">
                  {data.recentAudit.length === 0 && <li><EmptyState title="No activity recorded yet" /></li>}
                  {data.recentAudit.map((a) => (
                    <li key={a.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                      <div className="min-w-0"><p className="truncate"><span className="font-medium">{a.actor}</span> <Badge>{a.action}</Badge></p><p className="mt-0.5 truncate text-xs text-muted">{a.entity}{a.detail ? ` · ${a.detail}` : ""}</p></div>
                      <span className="shrink-0 text-xs text-muted">{timeAgo(a.at)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            <Card className={data.recentAudit ? "" : "lg:col-span-3"}>
              <CardHeader title="Quick links" />
              <ul className="mt-3 space-y-1 px-3 pb-4">
                {links.map((l) => (
                  <li key={l.href}><Link href={l.href} className="flex items-center justify-between rounded-lg px-2 py-2 text-sm hover:bg-surface2"><span className="flex items-center gap-2"><Briefcase className="h-4 w-4 text-muted" />{l.label}</span><ArrowRight className="h-4 w-4 text-muted" /></Link></li>
                ))}
                {can(user.roles, "it.manage") && <li><Link href="/admin/it" className="flex items-center justify-between rounded-lg px-2 py-2 text-sm hover:bg-surface2"><span className="flex items-center gap-2"><LifeBuoy className="h-4 w-4 text-muted" />IT service desk</span><ArrowRight className="h-4 w-4 text-muted" /></Link></li>}
                {can(user.roles, "hr.manage") && <li><Link href="/admin/hr" className="flex items-center justify-between rounded-lg px-2 py-2 text-sm hover:bg-surface2"><span className="flex items-center gap-2"><Inbox className="h-4 w-4 text-muted" />HR request queue</span><ArrowRight className="h-4 w-4 text-muted" /></Link></li>}
              </ul>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
