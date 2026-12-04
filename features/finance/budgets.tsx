"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Plus } from "lucide-react";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, Select } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api, ApiError, qs } from "@/lib/client";
import { compact, FIN, money, TabError, TabLoading, errText, useFinanceRights } from "./shared";

type Row = { id: string; fy: string; quarter: number; departmentId: string | null; departmentName: string; project: string; category: string; planned: number; actual: number; variance: string; utilisation: number; status: "OK" | "WARNING" | "OVER"; note: string };
type Data = { items: Row[]; chart: { name: string; planned: number; actual: number }[]; options: { departments: { id: string; name: string }[]; categories: string[]; fys: string[]; currentFy: string; currentQuarter: number } };
const tip = { contentStyle: { background: "var(--color-surface, #fff)", border: "1px solid var(--color-line, #e5e7eb)", borderRadius: 12, fontSize: 12 } };
const tone = (s: Row["status"]) => (s === "OVER" ? "red" : s === "WARNING" ? "amber" : "green") as "red" | "amber" | "green";
const barColor = (s: Row["status"]) => (s === "OVER" ? "bg-bad" : s === "WARNING" ? "bg-warn" : "bg-ok");

function BudgetForm({ row, data, defaults, onClose }: { row: Row | null; data: Data; defaults: { fy: string; quarter: number }; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = React.useState({ fy: row?.fy ?? defaults.fy, quarter: String(row?.quarter ?? defaults.quarter), departmentId: row?.departmentId ?? "", project: row?.project ?? "", category: row?.category ?? "", planned: row ? String(row.planned) : "", note: row?.note ?? "" });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const set = (k: string, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };
  const m = useMutation({
    mutationFn: () => { const body = { ...v, quarter: Number(v.quarter), departmentId: v.departmentId || null }; return row ? api.patch(`${FIN}/budgets/${row.id}`, body) : api.post(`${FIN}/budgets`, body); },
    onSuccess: () => { toast.success(row ? "Budget updated" : "Budget added"); qc.invalidateQueries({ queryKey: [FIN] }); onClose(); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errText(e)); },
  });
  const submit = () => {
    const er: Record<string, string> = {};
    if (!v.departmentId && !v.project.trim()) er.departmentId = "Choose a department or enter a project";
    if (v.planned === "" || !(Number(v.planned) >= 0)) er.planned = "Enter the planned amount";
    setErrors(er);
    if (!Object.keys(er).length) m.mutate();
  };
  return (
    <Modal open onClose={onClose} title={row ? "Edit budget" : "Add budget"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>{row ? "Save changes" : "Add budget"}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Financial year" error={errors.fy}><Select value={v.fy} onChange={(e) => set("fy", e.target.value)}>{data.options.fys.map((f) => <option key={f}>{f}</option>)}</Select></Field>
        <Field label="Quarter" error={errors.quarter}><Select value={v.quarter} onChange={(e) => set("quarter", e.target.value)}>{[1, 2, 3, 4].map((q) => <option key={q} value={q}>Q{q}</option>)}</Select></Field>
        <Field label="Department" error={errors.departmentId}><Select value={v.departmentId} onChange={(e) => set("departmentId", e.target.value)}><option value="">None</option>{data.options.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label="Project" error={errors.project}><Input value={v.project} onChange={(e) => set("project", e.target.value)} /></Field>
        <Field label="Category" error={errors.category} hint="Empty means all categories"><Select value={v.category} onChange={(e) => set("category", e.target.value)}><option value="">All categories</option>{data.options.categories.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Planned amount (₹)" required error={errors.planned}><Input inputMode="decimal" value={v.planned} onChange={(e) => set("planned", e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Note" error={errors.note}><Input value={v.note} onChange={(e) => set("note", e.target.value)} maxLength={300} /></Field></div>
      </div>
    </Modal>
  );
}

export function Budgets() {
  const { manage } = useFinanceRights();
  const [fy, setFy] = React.useState<string>("");
  const [quarter, setQuarter] = React.useState<string>("");
  const q = useQuery({
    queryKey: [FIN, "budgets", fy, quarter],
    queryFn: () => api.get<Data>(`${FIN}/budgets${qs({ fy, quarter })}`),
    placeholderData: (prev) => prev,
  });
  const [form, setForm] = React.useState<{ row: Row | null } | null>(null);
  if (q.isLoading) return <TabLoading cards={2} />;
  if (q.isError || !q.data) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data;
  const curFy = fy || d.options.currentFy, curQ = quarter || String(d.options.currentQuarter);
  const cols: Column<Row>[] = [
    { key: "who", header: "Department / project", sortValue: (r) => r.departmentName || r.project, cell: (r) => <div><p className="font-medium text-ink">{r.departmentName || "–"}</p><p className="text-xs text-muted">{[r.project && `Project: ${r.project}`, r.category || "All categories"].filter(Boolean).join(" · ")}</p></div>, csv: (r) => r.departmentName || r.project },
    { key: "q", header: "Quarter", hideOnMobile: true, sortValue: (r) => r.quarter, cell: (r) => `${r.fy} Q${r.quarter}`, csv: (r) => `${r.fy} Q${r.quarter}` },
    { key: "planned", header: "Planned", className: "text-right", sortValue: (r) => r.planned, cell: (r) => money(r.planned), csv: (r) => r.planned },
    { key: "actual", header: "Actual", className: "text-right", sortValue: (r) => r.actual, cell: (r) => money(r.actual), csv: (r) => r.actual },
    { key: "util", header: "Used", sortValue: (r) => r.utilisation, cell: (r) => (
      <div className="min-w-[140px]"><div className="flex items-center justify-between gap-2 text-xs"><Badge tone={tone(r.status)}>{r.status === "OVER" ? "Over budget" : r.status === "WARNING" ? "Near limit" : "On track"}</Badge><span>{r.utilisation >= 999 ? "No plan" : `${r.utilisation}%`}</span></div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={Math.min(100, r.utilisation)} aria-valuemin={0} aria-valuemax={100} aria-label="Budget used"><div className={`h-full rounded-full ${barColor(r.status)}`} style={{ width: `${Math.min(100, r.utilisation)}%` }} /></div></div>
    ), csv: (r) => r.utilisation },
    { key: "variance", header: "Remaining", className: "text-right", hideOnMobile: true, sortValue: (r) => Number(r.variance), cell: (r) => <span className={Number(r.variance) < 0 ? "text-bad" : ""}>{money(Number(r.variance))}</span>, csv: (r) => r.variance },
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Financial year" className="w-auto" value={curFy} onChange={(e) => setFy(e.target.value)}>{d.options.fys.map((f) => <option key={f} value={f}>FY {f}</option>)}</Select>
        <Select aria-label="Quarter" className="w-auto" value={curQ} onChange={(e) => setQuarter(e.target.value)}><option value="all">Whole year</option>{[1, 2, 3, 4].map((x) => <option key={x} value={x}>Q{x}</option>)}</Select>
        <p className="text-xs text-muted">Actual = approved expenses (before GST) plus bills (before GST) in the same period.</p>
      </div>
      {d.chart.length > 0 && (
        <Card>
          <CardHeader title="Planned vs actual" subtitle={curQ === "all" ? `FY ${curFy}` : `FY ${curFy}, Q${curQ}`} />
          <div className="h-64 p-4" role="img" aria-label="Bar chart of planned versus actual spend by department">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.chart} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" opacity={0.12} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval={0} />
                <YAxis tickFormatter={compact} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={52} />
                <Tooltip {...tip} formatter={(v) => money(Number(v))} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="planned" name="Planned" fill="#94a3b8" radius={[6, 6, 0, 0]} barSize={18} />
                <Bar dataKey="actual" name="Actual" fill="#6366f1" radius={[6, 6, 0, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
      <DataTable
        rows={d.items} columns={cols} searchText={(r) => `${r.departmentName} ${r.project} ${r.category}`}
        filters={[{ label: "Status", options: [{ value: "OK", label: "On track" }, { value: "WARNING", label: "Near limit" }, { value: "OVER", label: "Over budget" }], test: (r, v) => r.status === v }]}
        toolbar={manage ? <Button size="sm" onClick={() => setForm({ row: null })}><Plus className="h-4 w-4" aria-hidden />Add budget</Button> : undefined}
        onRowClick={manage ? (r) => setForm({ row: r }) : undefined} exportName="budgets"
        empty={{ title: "No budgets for this period", text: "Set what each department or project plans to spend this quarter.", action: manage ? <Button onClick={() => setForm({ row: null })}>Add budget</Button> : undefined }}
      />
      {form && <BudgetForm row={form.row} data={d} defaults={{ fy: curFy, quarter: curQ === "all" ? d.options.currentQuarter : Number(curQ) }} onClose={() => setForm(null)} />}
    </div>
  );
}
