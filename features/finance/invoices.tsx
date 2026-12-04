"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, FilePlus2, FileText, Sparkles, Wallet } from "lucide-react";
import { Badge, Button, Stat } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { FIN, StatusPill, TabError, TabLoading, errText, money, rupee, useFinanceRights } from "./shared";

type Row = { id: string; number: string | null; status: string; customer: string; invoiceDate: string; dueDate: string; currency: string; total: number; balance: number; daysOverdue: number; aiGenerated: boolean; sentTo: string };
type Data = { items: Row[]; counts: Record<string, number>; outstanding: number; overdue: number };
const STATUSES = ["DRAFT", "SENT", "VIEWED", "PARTIALLY_PAID", "PAID", "OVERDUE", "CANCELLED"];

/** The invoice list. New invoices are made in the AI generator (/admin/finance/invoices/new). */
export function Invoices() {
  const router = useRouter();
  const { manage } = useFinanceRights();
  const q = useQuery({ queryKey: [FIN, "invoices"], queryFn: () => api.get<Data>(`${FIN}/invoices`) });
  if (q.isLoading) return <TabLoading cards={3} />;
  if (q.isError || !q.data) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data;
  const cols: Column<Row>[] = [
    { key: "number", header: "Invoice", sortValue: (r) => r.number ?? "~", cell: (r) => <span className="font-mono text-xs font-medium text-brand">{r.number ?? "Draft"}</span>, csv: (r) => r.number ?? "Draft" },
    { key: "customer", header: "Customer", sortValue: (r) => r.customer, cell: (r) => <div><p className="font-medium text-ink">{r.customer || "–"}</p>{r.aiGenerated && <span className="inline-flex items-center gap-1 text-xs text-muted"><Sparkles className="h-3 w-3" aria-hidden />AI-drafted</span>}</div>, csv: (r) => r.customer },
    { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <div className="flex flex-wrap items-center gap-1"><StatusPill status={r.status} />{r.daysOverdue > 0 && <Badge tone="red">{r.daysOverdue}d</Badge>}</div>, csv: (r) => r.status },
    { key: "invoiceDate", header: "Date", sortValue: (r) => new Date(r.invoiceDate), hideOnMobile: true, cell: (r) => fmtDate(r.invoiceDate), csv: (r) => fmtDate(r.invoiceDate) },
    { key: "dueDate", header: "Due", sortValue: (r) => new Date(r.dueDate), hideOnMobile: true, cell: (r) => fmtDate(r.dueDate), csv: (r) => fmtDate(r.dueDate) },
    { key: "total", header: "Total", sortValue: (r) => r.total, className: "text-right", cell: (r) => <span className="tabular-nums">{money(r.total, r.currency)}</span>, csv: (r) => r.total },
    { key: "balance", header: "Balance", sortValue: (r) => r.balance, className: "text-right", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{r.status === "CANCELLED" || r.status === "DRAFT" ? "–" : money(r.balance, r.currency)}</span>, csv: (r) => r.balance },
  ];
  const newBtn = manage ? <Link href="/admin/finance/invoices/new"><Button><FilePlus2 className="h-4 w-4" aria-hidden />New invoice</Button></Link> : null;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Outstanding" value={rupee(d.outstanding)} icon={<Wallet className="h-5 w-5" />} hint="Open invoices, in INR" />
        <Stat label="Overdue" value={d.overdue} tone={d.overdue ? "red" : "green"} icon={<AlertTriangle className="h-5 w-5" />} hint="Past the due date" />
        <Stat label="Drafts" value={d.counts.DRAFT ?? 0} tone="blue" icon={<FileText className="h-5 w-5" />} hint="Not issued yet" />
      </div>
      <DataTable
        rows={d.items} columns={cols} searchText={(r) => `${r.number ?? ""} ${r.customer}`} exportName="invoices" pageSize={12}
        filters={[{ label: "Status", options: STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) })), test: (r, v) => r.status === v }]}
        toolbar={newBtn} onRowClick={(r) => router.push(`/admin/finance/invoices/${r.id}`)}
        empty={{ title: "No invoices yet", text: "Describe an invoice in plain words and let the app draft it, or fill the form by hand.", action: newBtn ?? undefined }}
      />
    </div>
  );
}
