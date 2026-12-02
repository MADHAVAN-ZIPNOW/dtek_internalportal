"use client";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { api } from "@/lib/client";
import { fmtDate, money } from "@/lib/utils";
import { Button, Card, ErrorState, PageHeader, Skeleton } from "@/components/ui";
import type { Payslip } from "./payroll";

type Detail = Payslip & { inWords: string; employee: { name: string; email: string; code: string; department: string; designation: string; location: string; joinedOn: string | null } };

export function PayslipView({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["payslip", id], queryFn: () => api.get<Detail>(`/api/payroll/payslips/${id}`), retry: false });
  if (q.isLoading) return <Card className="space-y-3 p-8"><Skeleton className="h-8 w-1/3" /><Skeleton className="h-40" /><Skeleton className="h-24" /></Card>;
  if (q.error || !q.data) return <Card><ErrorState message={(q.error as { status?: number })?.status === 404 ? "This payslip does not exist or is not yours." : (q.error as Error)?.message ?? "Could not load the payslip."} onRetry={() => q.refetch()} /></Card>;
  const p = q.data;
  const e = p.employee;
  const earn: [string, number][] = [["Basic salary", p.basic], ["House rent allowance", p.hra], ["Special allowances", p.allowances], ...(p.bonus ? [["Bonus", p.bonus] as [string, number]] : [])];
  const ded: [string, number][] = [["Provident fund", p.pf], ["Income tax (TDS)", p.tax], ...(p.otherDeductions ? [["Other deductions", p.otherDeductions] as [string, number]] : [])];
  return (
    <>
      <style>{`@media print { body * { visibility: hidden } #payslip, #payslip * { visibility: visible } #payslip { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
      <div className="print:hidden">
        <PageHeader crumbs={[{ label: "Payroll & benefits", href: "/payroll" }, { label: "Payslips" }, { label: p.period }]} title={`Payslip, ${p.period}`}
          actions={<><Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</Button><a href={`/api/payroll/payslips/${id}/download`}><Button><Download className="h-4 w-4" />Download</Button></a></>} />
      </div>
      <Card className="mx-auto max-w-3xl p-6 sm:p-8 print:max-w-none print:border-0 print:p-0 print:shadow-none" id="payslip">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-brand pb-4">
          <div><p className="text-xl font-semibold text-ink">Nexora Technologies Pvt. Ltd.</p><p className="text-xs text-muted">Chennai, India</p></div>
          <div className="text-right"><p className="font-semibold text-ink">Payslip</p><p className="text-sm text-muted">{p.period}</p></div>
        </div>
        <dl className="mt-5 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          {([["Employee", e.name], ["Employee ID", e.code], ["Designation", e.designation], ["Department", e.department], ["Location", e.location], ["Paid on", fmtDate(p.paidOn)]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-line/60 py-1"><dt className="text-muted">{k}</dt><dd className="font-medium text-ink">{v}</dd></div>)}
        </dl>
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <Table title="Earnings" rows={earn} totalLabel="Gross earnings" total={p.gross} />
          <Table title="Deductions" rows={ded} totalLabel="Total deductions" total={p.deductions} />
        </div>
        <div className="mt-6 flex items-center justify-between rounded-xl bg-brand-soft px-5 py-4"><span className="font-semibold text-ink">Net pay</span><span className="text-2xl font-semibold text-brand">{money(p.netPay)}</span></div>
        <p className="mt-2 text-sm text-muted">{p.inWords}</p>
        <p className="mt-6 text-xs text-muted">This is a system-generated payslip and does not require a signature. Confidential: for the named employee only.</p>
      </Card>
    </>
  );
}

function Table({ title, rows, totalLabel, total }: { title: string; rows: [string, number][]; totalLabel: string; total: number }) {
  return (
    <div>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand">{title}</h2>
      <table className="w-full text-sm"><tbody>
        {rows.map(([k, v]) => <tr key={k} className="border-b border-line"><td className="py-2 text-muted">{k}</td><td className="py-2 text-right text-ink">{money(v)}</td></tr>)}
        <tr className="bg-surface2/60 font-semibold"><td className="px-0 py-2.5">{totalLabel}</td><td className="py-2.5 text-right">{money(total)}</td></tr>
      </tbody></table>
    </div>
  );
}
