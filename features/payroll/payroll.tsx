"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Eye, FileText, HeartPulse, Lock, Plus, Receipt, Wallet } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/client";
import { fmtDate, money } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, StatusBadge, Tabs } from "@/components/ui";
import { DataTable } from "@/components/data-table";

export type Payslip = { id: string; month: number; year: number; period: string; basic: number; hra: number; allowances: number; bonus: number; pf: number; tax: number; otherDeductions: number; gross: number; deductions: number; netPay: number; paidOn: string };
type Tab = "payslips" | "salary" | "benefits" | "reimbursements" | "tax";
const TABS: { id: Tab; label: string }[] = [{ id: "payslips", label: "Payslips" }, { id: "salary", label: "Salary structure" }, { id: "benefits", label: "Benefits" }, { id: "reimbursements", label: "Reimbursements" }, { id: "tax", label: "Tax documents" }];
const COLORS = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b"];

export function Payroll() {
  const [tab, setTab] = React.useState<Tab>("payslips");
  return (
    <>
      <PageHeader title="Payroll & benefits" subtitle="Your pay, benefits and tax documents. Only you can see this page." actions={<Badge tone="green"><Lock className="h-3 w-3" />Private to you</Badge>} />
      <div className="space-y-5">
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
        {tab === "payslips" && <Payslips />}
        {tab === "salary" && <Salary />}
        {tab === "benefits" && <Benefits />}
        {tab === "reimbursements" && <Reimbursements />}
        {tab === "tax" && <Tax />}
      </div>
    </>
  );
}

function Payslips() {
  const router = useRouter();
  const [year, setYear] = React.useState("");
  const q = useQuery({ queryKey: ["payslips", year], queryFn: () => api.get<{ items: Payslip[]; years: number[] }>(`/api/payroll/payslips${year ? `?year=${year}` : ""}`), placeholderData: (p) => p });
  return (
    <DataTable rows={q.data?.items} loading={q.isLoading} error={q.error ? (q.error as Error).message : null} onRetry={() => q.refetch()} pageSize={12} exportName="payslips"
      onRowClick={(r) => router.push(`/payroll/payslips/${r.id}`)}
      toolbar={<Select aria-label="Filter by year" value={year} onChange={(e) => setYear(e.target.value)} className="h-10 w-32"><option value="">All years</option>{q.data?.years.map((y) => <option key={y} value={y}>{y}</option>)}</Select>}
      empty={{ title: "No payslips yet", text: "Your payslips appear here after each payroll run." }}
      columns={[
        { key: "period", header: "Pay period", sortValue: (r) => r.year * 100 + r.month, cell: (r) => <span className="inline-flex items-center gap-2 font-medium text-ink"><FileText className="h-4 w-4 text-brand" />{r.period}</span> },
        { key: "gross", header: "Gross", hideOnMobile: true, sortValue: (r) => r.gross, cell: (r) => money(r.gross), csv: (r) => r.gross },
        { key: "deductions", header: "Deductions", hideOnMobile: true, sortValue: (r) => r.deductions, cell: (r) => money(r.deductions), csv: (r) => r.deductions },
        { key: "netPay", header: "Net pay", sortValue: (r) => r.netPay, cell: (r) => <span className="font-semibold text-ink">{money(r.netPay)}</span>, csv: (r) => r.netPay },
        { key: "paidOn", header: "Paid on", hideOnMobile: true, sortValue: (r) => r.paidOn, cell: (r) => fmtDate(r.paidOn), csv: (r) => fmtDate(r.paidOn) },
        { key: "a", header: "", className: "text-right", cell: (r) => (
          <span className="inline-flex gap-1" onClick={(e) => e.stopPropagation()}>
            <Link href={`/payroll/payslips/${r.id}`} aria-label={`View payslip ${r.period}`}><Button variant="ghost" size="icon"><Eye className="h-4 w-4" /></Button></Link>
            <a href={`/api/payroll/payslips/${r.id}/download`} aria-label={`Download payslip ${r.period}`}><Button variant="ghost" size="icon"><Download className="h-4 w-4" /></Button></a>
          </span>) },
      ]} />
  );
}

type Salary = { structure: null | { asOf: string; monthly: { name: string; value: number }[]; monthlyCtc: number; annualCtc: number; annual: { name: string; value: number }[] } };
function Salary() {
  const q = useQuery({ queryKey: ["salary"], queryFn: () => api.get<Salary>("/api/payroll/salary") });
  if (q.isLoading) return <Card className="space-y-3 p-6"><Skeleton className="h-6 w-1/4" /><Skeleton className="h-56" /></Card>;
  if (q.error) return <Card><ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /></Card>;
  const s = q.data?.structure;
  if (!s) return <Card><EmptyState icon={<Wallet className="h-6 w-6" />} title="No salary data yet" text="Your structure appears once your first payslip is processed." /></Card>;
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <Card>
        <CardHeader title="Cost to company" subtitle={`Based on your ${s.asOf} payslip`} />
        <div className="grid grid-cols-2 gap-3 p-5">
          <div className="rounded-xl bg-brand-soft p-4"><p className="text-xs text-muted">Annual CTC</p><p className="mt-1 text-2xl font-semibold text-brand">{money(s.annualCtc)}</p></div>
          <div className="rounded-xl bg-surface2 p-4"><p className="text-xs text-muted">Monthly CTC</p><p className="mt-1 text-2xl font-semibold text-ink">{money(s.monthlyCtc)}</p></div>
        </div>
        <table className="w-full text-sm"><thead><tr className="border-y border-line bg-surface2/60 text-left text-xs uppercase tracking-wide text-muted"><th className="px-5 py-2.5 font-medium">Component</th><th className="px-3 py-2.5 text-right font-medium">Monthly</th><th className="px-5 py-2.5 text-right font-medium">Annual</th></tr></thead>
          <tbody>{s.monthly.map((c, i) => <tr key={c.name} className="border-b border-line last:border-0"><td className="px-5 py-3"><span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[i % 4] }} />{c.name}</span></td><td className="px-3 py-3 text-right">{money(c.value)}</td><td className="px-5 py-3 text-right font-medium">{money(s.annual[i]!.value)}</td></tr>)}</tbody></table>
      </Card>
      <Card>
        <CardHeader title="Where your CTC goes" />
        <div className="h-72 p-4" role="img" aria-label={`Salary split: ${s.monthly.map((c) => `${c.name} ${money(c.value)}`).join(", ")}`}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart><Pie data={s.monthly} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="85%" paddingAngle={2} stroke="none">{s.monthly.map((_, i) => <Cell key={i} fill={COLORS[i % 4]} />)}</Pie><Tooltip formatter={(v) => money(Number(v))} contentStyle={{ borderRadius: 12, border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }} /></PieChart>
          </ResponsiveContainer>
        </div>
        <p className="px-5 pb-5 text-xs text-muted">Employer PF is shown as part of CTC. Bonuses and variable pay are excluded.</p>
      </Card>
    </div>
  );
}

type Benefit = { id: string; name: string; kind: string; description: string; coverage: string; provider: string };
function Benefits() {
  const q = useQuery({ queryKey: ["benefits"], queryFn: () => api.get<{ items: Benefit[] }>("/api/payroll/benefits") });
  if (q.isLoading) return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Card key={i} className="space-y-3 p-5"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-16" /></Card>)}</div>;
  if (q.error) return <Card><ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /></Card>;
  if (!q.data?.items.length) return <Card><EmptyState icon={<HeartPulse className="h-6 w-6" />} title="No benefits listed" text="Your benefits will appear here." /></Card>;
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {q.data.items.map((b) => (
        <Card key={b.id} className="flex flex-col gap-3 p-5">
          <div className="flex items-start justify-between gap-2"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><HeartPulse className="h-5 w-5" /></span><Badge>{b.kind}</Badge></div>
          <div><h3 className="font-semibold text-ink">{b.name}</h3><p className="mt-1 text-sm text-muted">{b.description}</p></div>
          <dl className="mt-auto space-y-1.5 border-t border-line pt-3 text-sm">
            {b.coverage && <div className="flex justify-between gap-3"><dt className="text-muted">Coverage</dt><dd className="text-right font-medium text-ink">{b.coverage}</dd></div>}
            {b.provider && <div className="flex justify-between gap-3"><dt className="text-muted">Provider</dt><dd className="text-right font-medium text-ink">{b.provider}</dd></div>}
          </dl>
        </Card>
      ))}
    </div>
  );
}

type Reimb = { id: string; title: string; category: string; amount: number; status: string; submittedOn: string };
function Reimbursements() {
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const q = useQuery({ queryKey: ["reimb"], queryFn: () => api.get<{ items: Reimb[]; categories: string[] }>("/api/payroll/reimbursements") });
  const [f, setF] = React.useState({ title: "", category: "", amount: "" });
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const create = useMutation({
    mutationFn: () => api.post("/api/payroll/reimbursements", { title: f.title, category: f.category, amount: f.amount === "" ? undefined : Number(f.amount) }),
    onSuccess: () => { toast.success("Reimbursement submitted"); qc.invalidateQueries({ queryKey: ["reimb"] }); setOpen(false); setF({ title: "", category: "", amount: "" }); setErrs({}); },
    onError: (e) => { if (e instanceof ApiError) { setErrs(e.fields ?? {}); toast.error(e.message); } },
  });
  return (
    <>
      <DataTable rows={q.data?.items} loading={q.isLoading} error={q.error ? (q.error as Error).message : null} onRetry={() => q.refetch()} exportName="reimbursements" searchText={(r) => `${r.title} ${r.category}`}
        filters={[{ label: "Status", options: ["PENDING", "APPROVED", "REJECTED"].map((s) => ({ value: s, label: s[0] + s.slice(1).toLowerCase() })), test: (r, v) => r.status === v }]}
        toolbar={<Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New claim</Button>}
        empty={{ title: "No claims yet", text: "Submit a claim for travel, meals, learning and more.", action: <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New claim</Button> }}
        columns={[
          { key: "title", header: "Claim", sortValue: (r) => r.title, cell: (r) => <span className="inline-flex items-center gap-2 font-medium text-ink"><Receipt className="h-4 w-4 text-brand" />{r.title}</span> },
          { key: "category", header: "Category", hideOnMobile: true, sortValue: (r) => r.category },
          { key: "amount", header: "Amount", sortValue: (r) => r.amount, cell: (r) => money(r.amount), csv: (r) => r.amount },
          { key: "submittedOn", header: "Submitted", hideOnMobile: true, sortValue: (r) => r.submittedOn, cell: (r) => fmtDate(r.submittedOn), csv: (r) => fmtDate(r.submittedOn) },
          { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusBadge status={r.status} /> },
        ]} />
      <Modal open={open} onClose={() => setOpen(false)} title="New reimbursement claim" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={create.isPending} onClick={() => create.mutate()}>Submit claim</Button></>}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <Field label="Title" required error={errs.title}><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Client visit cab fare" maxLength={120} /></Field>
          <Field label="Category" required error={errs.category}><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">Choose…</option>{q.data?.categories.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Amount (INR)" required error={errs.amount}><Input type="number" min="0" step="0.01" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        </form>
      </Modal>
    </>
  );
}

type Fy = { fy: number; label: string; months: number; gross: number; tax: number; pf: number; net: number; complete: boolean };
function Tax() {
  const q = useQuery({ queryKey: ["tax"], queryFn: () => api.get<{ items: Fy[] }>("/api/payroll/tax") });
  if (q.isLoading) return <Card className="space-y-3 p-6"><Skeleton className="h-6 w-1/4" /><Skeleton className="h-32" /></Card>;
  if (q.error) return <Card><ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /></Card>;
  if (!q.data?.items.length) return <Card><EmptyState icon={<FileText className="h-6 w-6" />} title="No tax documents yet" text="An annual summary appears once you have payslips for a financial year." /></Card>;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {q.data.items.map((t) => (
        <Card key={t.fy} className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div><h3 className="font-semibold text-ink">Annual tax summary FY {t.label}</h3><p className="text-xs text-muted">Form 16 style · {t.months} of 12 months{t.complete ? "" : " (year in progress)"}</p></div>
            <Badge tone={t.complete ? "green" : "amber"}>{t.complete ? "Complete" : "In progress"}</Badge>
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
            <div><dt className="text-xs text-muted">Gross salary</dt><dd className="font-semibold text-ink">{money(t.gross)}</dd></div>
            <div><dt className="text-xs text-muted">Tax deducted</dt><dd className="font-semibold text-ink">{money(t.tax)}</dd></div>
            <div><dt className="text-xs text-muted">Net paid</dt><dd className="font-semibold text-ink">{money(t.net)}</dd></div>
          </dl>
          <a href={`/api/payroll/tax/${t.fy}/download`} className="mt-4 inline-block"><Button variant="secondary" size="sm"><Download className="h-4 w-4" />Download summary</Button></a>
        </Card>
      ))}
    </div>
  );
}
