"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Banknote, EyeOff, Landmark, Users, Wallet } from "lucide-react";
import { Card, CardHeader, Select, Stat } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api, qs } from "@/lib/client";
import { compact, FIN, money, TabEmpty, TabError, TabLoading, errText } from "./shared";

type Row = { name: string; headcount: number; gross: number; deductions: number; net: number; hidden?: boolean; id?: string };
type Data =
  | { empty: true; periods: []; note: string }
  | {
      empty: false; month: number; year: number; label: string; rows: Row[]; total: Row & { hiddenGroup: boolean }; trend: { label: string; total: number; headcount: number }[];
      periods: { month: number; year: number; label: string }[]; minGroup: number; note: string;
    };
const tip = { contentStyle: { background: "var(--color-surface, #fff)", border: "1px solid var(--color-line, #e5e7eb)", borderRadius: 12, fontSize: 12 } };

/** Read-only payroll cost per department. Individual salaries are never fetched or shown. */
export function PayrollCost() {
  const [period, setPeriod] = React.useState("");
  const [m, y] = period.split("-");
  const q = useQuery({ queryKey: [FIN, "payroll-cost", period], queryFn: () => api.get<Data>(`${FIN}/payroll-cost${qs({ month: m, year: y })}`), placeholderData: (p) => p });
  if (q.isLoading) return <TabLoading />;
  if (q.isError || !q.data) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data;
  if (d.empty) return <TabEmpty title="No payroll data yet" text="Payroll cost appears here once payslips have been issued for a month." />;
  const rows: (Row & { id: string })[] = d.rows.map((r) => ({ ...r, id: r.name }));
  const cols: Column<Row & { id: string }>[] = [
    { key: "name", header: "Department", sortValue: (r) => r.name, cell: (r) => <span className="font-medium text-ink">{r.name}</span>, csv: (r) => r.name },
    { key: "headcount", header: "People", className: "text-right", sortValue: (r) => r.headcount, cell: (r) => r.headcount, csv: (r) => r.headcount },
    { key: "gross", header: "Gross pay", className: "text-right", sortValue: (r) => r.gross, cell: (r) => (r.hidden ? <Hidden /> : money(r.gross)), csv: (r) => (r.hidden ? "Not shown" : r.gross) },
    { key: "deductions", header: "Deductions", className: "text-right", hideOnMobile: true, sortValue: (r) => r.deductions, cell: (r) => (r.hidden ? <Hidden /> : money(r.deductions)), csv: (r) => (r.hidden ? "Not shown" : r.deductions) },
    { key: "net", header: "Net pay", className: "text-right", sortValue: (r) => r.net, cell: (r) => (r.hidden ? <Hidden /> : money(r.net)), csv: (r) => (r.hidden ? "Not shown" : r.net) },
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Select aria-label="Payroll month" className="w-auto" value={`${d.month}-${d.year}`} onChange={(e) => setPeriod(e.target.value)}>{d.periods.map((p) => <option key={`${p.month}-${p.year}`} value={`${p.month}-${p.year}`}>{p.label}</option>)}</Select>
      </div>
      <div role="note" className="flex items-start gap-2 rounded-xl border border-line bg-surface2/60 px-4 py-3 text-sm text-muted"><EyeOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span>{d.note}</span></div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="People paid" value={d.total.headcount} icon={<Users className="h-5 w-5" />} hint={d.label} />
        <Stat label="Gross pay cost" value={money(d.total.gross)} icon={<Banknote className="h-5 w-5" />} />
        <Stat label="Deductions" value={money(d.total.deductions)} tone="amber" icon={<Landmark className="h-5 w-5" />} hint="PF, tax and others" />
        <Stat label="Net pay" value={money(d.total.net)} tone="green" icon={<Wallet className="h-5 w-5" />} />
      </div>
      {d.total.hiddenGroup && <p className="text-xs text-muted">Totals leave out teams with fewer than {d.minGroup} people.</p>}
      <Card>
        <CardHeader title="Gross pay cost, last 6 months" />
        <div className="h-56 p-4" role="img" aria-label="Bar chart of total gross payroll cost for the last six months">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={d.trend} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" opacity={0.12} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis tickFormatter={compact} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={52} />
              <Tooltip {...tip} formatter={(v) => money(Number(v))} />
              <Bar dataKey="total" name="Gross pay" fill="#6366f1" radius={[6, 6, 0, 0]} barSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <DataTable rows={rows} columns={cols} exportName={`payroll-cost-${d.year}-${d.month}`} empty={{ title: "No payslips this month" }} />
    </div>
  );
}
const Hidden = () => <span className="text-xs text-muted">Not shown (fewer than 3 people)</span>;
