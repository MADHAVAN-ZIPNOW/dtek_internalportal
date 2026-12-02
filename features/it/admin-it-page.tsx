"use client";
import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, Clock, Inbox, ShieldCheck, PackageCheck, CalendarClock } from "lucide-react";
import { Card, CardHeader, ErrorState, PageHeader, Skeleton, Stat, Tabs, label } from "@/components/ui";
import { api } from "@/lib/client";
import { StaffQueue } from "@/features/hr-requests/work-tables";
import { errMsg } from "@/features/hr-requests/work-item";
import { IT_CATEGORIES } from "./shared";
import { AdminAssets } from "./admin-assets";
import { AdminKb } from "./admin-kb";
import { AdminCatalog } from "./admin-catalog";
import { fmtDate } from "@/lib/utils";

const TABS = [{ id: "dashboard", label: "Dashboard" }, { id: "tickets", label: "Tickets" }, { id: "assets", label: "Assets" }, { id: "kb", label: "Knowledge base" }, { id: "catalog", label: "Service catalog" }] as const;
type Tab = (typeof TABS)[number]["id"];

const STATUS_COLORS: Record<string, string> = { OPEN: "#0ea5e9", IN_PROGRESS: "#6366f1", ON_HOLD: "#f59e0b", RESOLVED: "#10b981", CLOSED: "#94a3b8" };
const BAR = "#6366f1";
const tip = { contentStyle: { background: "var(--color-surface, #fff)", border: "1px solid var(--color-line, #e5e7eb)", borderRadius: 12, fontSize: 12 } };

type Dash = {
  totals: { total: number; open: number; overdue: number; avgAgeDays: number; breached: number; slaRate: number };
  byStatus: { name: string; value: number }[]; byCategory: { name: string; value: number }[]; volume: { date: string; tickets: number }[];
  assets: { byStatus: { name: string; value: number }[]; pendingRequests: number; warrantySoon: number };
};

function Dashboard() {
  const q = useQuery({ queryKey: ["/api/admin/it/dashboard"], queryFn: () => api.get<Dash>("/api/admin/it/dashboard") });
  if (q.isLoading) return <div className="space-y-4"><div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div><Skeleton className="h-72 rounded-2xl" /></div>;
  if (q.isError || !q.data) return <Card><ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /></Card>;
  const d = q.data;
  const status = d.byStatus.map((s) => ({ ...s, label: label(s.name) }));
  const cats = d.byCategory.map((s) => ({ name: label(s.name), value: s.value })).sort((a, b) => b.value - a.value);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Open tickets" value={d.totals.open} icon={<Inbox className="h-5 w-5" />} hint={`${d.totals.total} in total`} />
        <Stat label="Overdue now" value={d.totals.overdue} tone={d.totals.overdue ? "red" : "green"} icon={<AlertTriangle className="h-5 w-5" />} hint="Open and past SLA target" />
        <Stat label="Average age" value={`${d.totals.avgAgeDays} d`} tone="amber" icon={<Clock className="h-5 w-5" />} hint="Of open tickets" />
        <Stat label="SLA compliance" value={`${d.totals.slaRate}%`} tone={d.totals.slaRate >= 90 ? "green" : "amber"} icon={<ShieldCheck className="h-5 w-5" />} hint={`${d.totals.breached} breaches`} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Ticket volume" subtitle="New tickets per day, last 30 days" />
          <div className="h-64 p-4" role="img" aria-label="Area chart of tickets raised per day over the last 30 days">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={d.volume} margin={{ left: -20, right: 8, top: 8 }}>
                <defs><linearGradient id="vol" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={BAR} stopOpacity={0.35} /><stop offset="100%" stopColor={BAR} stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" opacity={0.12} />
                <XAxis dataKey="date" tickFormatter={(v: string) => fmtDate(v, "d MMM")} tick={{ fontSize: 11 }} interval={4} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip {...tip} labelFormatter={(v) => fmtDate(String(v))} />
                <Area type="monotone" dataKey="tickets" name="Tickets" stroke={BAR} strokeWidth={2} fill="url(#vol)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardHeader title="By status" />
          <div className="h-64 p-2" role="img" aria-label="Donut chart of tickets by status">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={status} dataKey="value" nameKey="label" innerRadius={52} outerRadius={80} paddingAngle={2}>{status.map((s) => <Cell key={s.name} fill={STATUS_COLORS[s.name] ?? "#94a3b8"} />)}</Pie>
                <Tooltip {...tip} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="By category" subtitle="All tickets" />
          <div className="h-60 p-4" role="img" aria-label="Bar chart of tickets by category">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cats} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="currentColor" opacity={0.12} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
                <Tooltip {...tip} cursor={{ fill: "rgba(99,102,241,0.08)" }} />
                <Bar dataKey="value" name="Tickets" fill={BAR} radius={[0, 6, 6, 0]} barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <div className="grid gap-4">
          <Stat label="Asset requests to review" value={d.assets.pendingRequests} tone="amber" icon={<PackageCheck className="h-5 w-5" />} hint="New requests and returns" />
          <Stat label="Warranties ending in 60 days" value={d.assets.warrantySoon} tone="blue" icon={<CalendarClock className="h-5 w-5" />} />
        </div>
      </div>
    </div>
  );
}

export function AdminItPage() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const t = sp.get("tab");
  const [tab, setTabState] = React.useState<Tab>(TABS.some((x) => x.id === t) ? (t as Tab) : sp.get("open") ? "tickets" : "dashboard");
  const setTab = (v: Tab) => { setTabState(v); router.replace(`${path}?tab=${v}`, { scroll: false }); };
  return (
    <div>
      <PageHeader title="IT service desk" subtitle="Tickets, asset inventory, self-service content and the service catalog." crumbs={[{ label: "Administration", href: "/admin" }, { label: "IT service desk" }]} />
      <Tabs tabs={[...TABS]} value={tab} onChange={setTab} />
      <div className="pt-6" role="tabpanel">
        {tab === "dashboard" && <Dashboard />}
        {tab === "tickets" && <StaffQueue listUrl="/api/admin/it/tickets" categories={IT_CATEGORIES} noun="ticket" exportName="it-tickets" />}
        {tab === "assets" && <AdminAssets />}
        {tab === "kb" && <AdminKb />}
        {tab === "catalog" && <AdminCatalog />}
      </div>
    </div>
  );
}
