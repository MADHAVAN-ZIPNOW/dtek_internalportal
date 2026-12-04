"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowRight, Banknote, CalendarClock, CheckCircle2, FileWarning, Percent, Receipt, Scale, TrendingUp, Wallet } from "lucide-react";
import { Badge, Button, Card, CardHeader, Field, Select, Stat } from "@/components/ui";
import { api } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { fyOf } from "@/lib/finance/india";
import { FIN, TabEmpty, TabError, TabLoading, compact, errText, rupee } from "./shared";
import { fyOptions } from "./reports";

type Pt = { name: string; value: number };
type Data = {
  fy: string; empty: boolean;
  kpis: { revenue: number; receivables: number; payables: number; cash: number; monthlyExpenses: number; gstPayable: number; gstOutput: number; gstInput: number; netProfit: number; expensesFy: number; invoicesIssued: number; openInvoices: number; openBills: number };
  revenueVsExpense: { month: string; revenue: number; expense: number }[];
  ageing: Pt[]; expenseByCategory: Pt[]; expenseByDepartment: Pt[]; topCustomers: Pt[];
  cashFlow: { month: string; inflow: number; outflow: number; cash: number }[];
  alerts: {
    overdueInvoices: { count: number; amount: number; oldest: string | null };
    billsDueSoon: { count: number; amount: number; items: { number: string; vendor: string; due: string; amount: number }[] };
    billsOverdue: { count: number; amount: number };
    gst: { form: string; period: string; due: string; days: number; status: "past" | "soon" | "upcoming" }[];
    budgetOverruns: { name: string; planned: number; actual: number; over: number }[];
    budgetQuarter: string;
  };
};

const C = { revenue: "#6366f1", expense: "#f59e0b", in: "#10b981", out: "#ef4444", line: "#0ea5e9" };
const AGE_COLORS: Record<string, string> = { "Not due": "#94a3b8", "0-30": "#f59e0b", "31-60": "#f97316", "61-90": "#ef4444", "90+": "#b91c1c" };
const PIE = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6", "#94a3b8"];
const tip = { contentStyle: { background: "var(--color-surface, #fff)", border: "1px solid var(--color-line, #e5e7eb)", borderRadius: 12, fontSize: 12 } };
const money = (v: unknown) => rupee(Number(v));
const tick = { fontSize: 11 };
const hasData = (a: Pt[]) => a.some((x) => x.value > 0);

function ChartCard({ title, subtitle, label, children, empty, span }: { title: string; subtitle?: string; label: string; children: React.ReactNode; empty?: boolean; span?: string }) {
  return (
    <Card className={span}>
      <CardHeader title={title} subtitle={subtitle} />
      {empty ? <p className="px-5 py-12 text-center text-sm text-muted">Nothing to chart yet.</p> : <div className="h-64 p-4" role="img" aria-label={label}>{children}</div>}
    </Card>
  );
}
const Money = ({ v }: { v: number }) => <span title={rupee(v)}>{compact(v)}</span>;

function Alert({ tone, icon, children, action }: { tone: "red" | "amber" | "green" | "gray"; icon: React.ReactNode; children: React.ReactNode; action?: React.ReactNode }) {
  const c = { red: "text-bad bg-red-500/10", amber: "text-warn bg-amber-500/10", green: "text-ok bg-emerald-500/10", gray: "text-muted bg-surface2" }[tone];
  return (
    <li className="flex items-start gap-3 px-5 py-3">
      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${c}`} aria-hidden>{icon}</span>
      <div className="min-w-0 flex-1 text-sm">{children}</div>
      {action}
    </li>
  );
}

function Alerts({ a, onOpen }: { a: Data["alerts"]; onOpen: (t: string) => void }) {
  const go = (t: string, label: string) => <Button variant="ghost" size="sm" onClick={() => onOpen(t)} aria-label={label}>Open<ArrowRight className="h-3.5 w-3.5" aria-hidden /></Button>;
  return (
    <Card>
      <CardHeader title="Needs attention" subtitle="Overdue money, bills coming due, filing dates and budgets" />
      <ul className="mt-2 divide-y divide-line pb-2" aria-label="Alerts">
        {a.overdueInvoices.count > 0
          ? <Alert tone="red" icon={<FileWarning className="h-4 w-4" />} action={go("invoices", "Open invoices")}><p className="font-medium">{a.overdueInvoices.count} overdue invoice{a.overdueInvoices.count > 1 ? "s" : ""}: {rupee(a.overdueInvoices.amount)}</p>{a.overdueInvoices.oldest && <p className="text-xs text-muted">Oldest was due {fmtDate(a.overdueInvoices.oldest)}</p>}</Alert>
          : <Alert tone="green" icon={<CheckCircle2 className="h-4 w-4" />}><p className="font-medium">No overdue invoices</p></Alert>}
        {a.billsDueSoon.count > 0
          ? <Alert tone="amber" icon={<CalendarClock className="h-4 w-4" />} action={go("bills", "Open bills")}>
              <p className="font-medium">{a.billsDueSoon.count} bill{a.billsDueSoon.count > 1 ? "s" : ""} due this week: {rupee(a.billsDueSoon.amount)}</p>
              <ul className="mt-1 space-y-0.5 text-xs text-muted">{a.billsDueSoon.items.map((b) => <li key={b.number}>{b.vendor} · {b.number} · {rupee(b.amount)} · {fmtDate(b.due)}</li>)}</ul>
            </Alert>
          : <Alert tone="green" icon={<CheckCircle2 className="h-4 w-4" />}><p className="font-medium">No bills due in the next 7 days</p></Alert>}
        {a.billsOverdue.count > 0 && <Alert tone="red" icon={<AlertTriangle className="h-4 w-4" />} action={go("bills", "Open bills")}><p className="font-medium">{a.billsOverdue.count} bill{a.billsOverdue.count > 1 ? "s" : ""} past due: {rupee(a.billsOverdue.amount)}</p></Alert>}
        {a.gst.map((g) => (
          <Alert key={g.form + g.period} tone={g.status === "soon" ? "amber" : g.status === "past" ? "gray" : "gray"} icon={<CalendarClock className="h-4 w-4" />} action={go("gst", `Open GST for ${g.form}`)}>
            <p className="font-medium">{g.form} for {g.period}: due {fmtDate(g.due)} {g.status === "soon" && <Badge tone="amber">{g.days === 0 ? "today" : `in ${g.days} day${g.days > 1 ? "s" : ""}`}</Badge>}{g.status === "past" && <Badge tone="gray">date passed</Badge>}</p>
            {g.status === "past" && <p className="text-xs text-muted">Confirm this return was filed.</p>}
          </Alert>
        ))}
        {a.budgetOverruns.length > 0
          ? <Alert tone="red" icon={<Scale className="h-4 w-4" />} action={go("budgets", "Open budgets")}>
              <p className="font-medium">{a.budgetOverruns.length} budget{a.budgetOverruns.length > 1 ? "s" : ""} over plan ({a.budgetQuarter})</p>
              <ul className="mt-1 space-y-0.5 text-xs text-muted">{a.budgetOverruns.slice(0, 4).map((b) => <li key={b.name}>{b.name}: {rupee(b.actual)} of {rupee(b.planned)} (over by {rupee(b.over)})</li>)}</ul>
            </Alert>
          : <Alert tone="green" icon={<CheckCircle2 className="h-4 w-4" />}><p className="font-medium">Budgets within plan for {a.budgetQuarter}</p></Alert>}
      </ul>
    </Card>
  );
}

export function FinanceDashboard({ onOpen }: { onOpen: (tab: string) => void }) {
  const [fy, setFy] = React.useState(fyOf(new Date()));
  const q = useQuery({ queryKey: [FIN, "dashboard", fy], queryFn: () => api.get<Data>(`${FIN}/dashboard?fy=${fy}`), placeholderData: (p) => p });
  if (q.isLoading) return <TabLoading cards={8} />;
  if (q.isError || !q.data) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data, k = d.kpis;
  const filter = <div className="w-44"><Field label="Financial year"><Select value={fy} onChange={(e) => setFy(e.target.value)}>{fyOptions().map((f) => <option key={f} value={f}>FY {f}</option>)}</Select></Field></div>;

  if (d.empty) return <div className="space-y-5"><div className="flex justify-end">{filter}</div><TabEmpty title="No finance data yet" text="Create your first invoice, bill or bank account and this dashboard fills in by itself." action={<Button onClick={() => onOpen("invoices")}>Go to invoices</Button>} /></div>;

  return (
    <div className="space-y-5">
      <div className="flex justify-end">{filter}</div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Total revenue" value={<Money v={k.revenue} />} icon={<TrendingUp className="h-5 w-5" />} hint={`${k.invoicesIssued} invoice${k.invoicesIssued === 1 ? "" : "s"} in FY ${d.fy}, before GST`} />
        <Stat label="Receivables outstanding" value={<Money v={k.receivables} />} tone="amber" icon={<Receipt className="h-5 w-5" />} hint={`${k.openInvoices} open invoice${k.openInvoices === 1 ? "" : "s"}`} />
        <Stat label="Payables due" value={<Money v={k.payables} />} tone="red" icon={<Wallet className="h-5 w-5" />} hint={`${k.openBills} open bill${k.openBills === 1 ? "" : "s"}, net of TDS`} />
        <Stat label="Cash in hand" value={<Money v={k.cash} />} tone="green" icon={<Banknote className="h-5 w-5" />} hint="All bank and cash accounts" />
        <Stat label="Expenses this month" value={<Money v={k.monthlyExpenses} />} tone="amber" icon={<Wallet className="h-5 w-5" />} hint="Approved claims and bills, before GST" />
        <Stat label="GST payable" value={<Money v={k.gstPayable} />} tone={k.gstPayable > 0 ? "red" : "green"} icon={<Percent className="h-5 w-5" />} hint={`This month: output ${compact(k.gstOutput)} minus credit ${compact(k.gstInput)}`} />
        <Stat label="Net profit" value={<Money v={k.netProfit} />} tone={k.netProfit >= 0 ? "green" : "red"} icon={<Scale className="h-5 w-5" />} hint="Revenue minus expenses, bills and payroll cost, FY to date" />
        <Stat label="Overdue invoices" value={d.alerts.overdueInvoices.count} tone={d.alerts.overdueInvoices.count ? "red" : "green"} icon={<FileWarning className="h-5 w-5" />} hint={d.alerts.overdueInvoices.count ? rupee(d.alerts.overdueInvoices.amount) : "All paid on time"} />
      </div>

      <Alerts a={d.alerts} onOpen={onOpen} />

      <div className="grid gap-5 lg:grid-cols-3">
        <ChartCard span="lg:col-span-2" title="Revenue vs expenses" subtitle={`Month by month, FY ${d.fy}`} label="Bar chart of revenue and expenses for each month of the financial year" empty={!d.revenueVsExpense.some((m) => m.revenue || m.expense)}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={d.revenueVsExpense} margin={{ left: -8, right: 8, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" opacity={0.12} />
              <XAxis dataKey="month" tick={tick} tickLine={false} axisLine={false} />
              <YAxis tick={tick} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v)} />
              <Tooltip {...tip} formatter={money} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="revenue" name="Revenue" fill={C.revenue} radius={[4, 4, 0, 0]} /><Bar dataKey="expense" name="Expenses" fill={C.expense} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Receivables ageing" subtitle="Open invoices by days overdue" label="Bar chart of open receivables by age bucket" empty={!hasData(d.ageing)}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={d.ageing} margin={{ left: -8, right: 8, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" opacity={0.12} />
              <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={false} />
              <YAxis tick={tick} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v)} />
              <Tooltip {...tip} formatter={money} />
              <Bar dataKey="value" name="Outstanding" radius={[4, 4, 0, 0]}>{d.ageing.map((a) => <Cell key={a.name} fill={AGE_COLORS[a.name] ?? "#94a3b8"} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <ChartCard title="Expenses by category" subtitle={`FY ${d.fy}`} label="Bar chart of expenses by category" empty={!hasData(d.expenseByCategory)}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={d.expenseByCategory} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="currentColor" opacity={0.12} />
              <XAxis type="number" tick={tick} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v)} />
              <YAxis type="category" dataKey="name" width={96} tick={tick} tickLine={false} axisLine={false} />
              <Tooltip {...tip} formatter={money} cursor={{ fill: "rgba(99,102,241,0.08)" }} />
              <Bar dataKey="value" name="Spent" fill={C.expense} radius={[0, 6, 6, 0]} barSize={14} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Expenses by department" subtitle={`FY ${d.fy}`} label="Donut chart of expenses by department" empty={!hasData(d.expenseByDepartment)}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={d.expenseByDepartment} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}>{d.expenseByDepartment.map((_, i) => <Cell key={i} fill={PIE[i % PIE.length]} />)}</Pie>
              <Tooltip {...tip} formatter={money} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Top customers" subtitle={`By revenue, FY ${d.fy}`} label="Bar chart of the five customers with the most revenue" empty={!hasData(d.topCustomers)}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={d.topCustomers} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="currentColor" opacity={0.12} />
              <XAxis type="number" tick={tick} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v)} />
              <YAxis type="category" dataKey="name" width={96} tick={tick} tickLine={false} axisLine={false} />
              <Tooltip {...tip} formatter={money} cursor={{ fill: "rgba(99,102,241,0.08)" }} />
              <Bar dataKey="value" name="Revenue" fill={C.revenue} radius={[0, 6, 6, 0]} barSize={14} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <ChartCard title="Cash flow" subtitle="Money in, money out and the cash balance line" label="Chart of monthly cash in and out with a line for the running cash balance" empty={!d.cashFlow.some((m) => m.inflow || m.outflow || m.cash)}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={d.cashFlow} margin={{ left: -8, right: 8, top: 8 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" opacity={0.12} />
            <XAxis dataKey="month" tick={tick} tickLine={false} axisLine={false} />
            <YAxis tick={tick} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v)} />
            <Tooltip {...tip} formatter={money} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="inflow" name="Money in" fill={C.in} radius={[4, 4, 0, 0]} /><Bar dataKey="outflow" name="Money out" fill={C.out} radius={[4, 4, 0, 0]} />
            <Line type="monotone" dataKey="cash" name="Cash balance" stroke={C.line} strokeWidth={2} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
