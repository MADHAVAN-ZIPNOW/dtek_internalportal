"use client";
/** One invoice: the document itself, its status, payments and the actions (PDF, e-mail, reminder, record payment, cancel). A draft opens in the editor. */
import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Ban, BellRing, Copy, CreditCard, Download, Mail } from "lucide-react";
import { Badge, Button, Card, CardHeader, ErrorState, Field, Input, Modal, Select, Skeleton, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/client";
import { fmtDate, fmtDateTime } from "@/lib/utils";
import type { InvoiceTotals } from "@/lib/finance/gst";
import type { InvoiceDoc } from "@/lib/finance/invoice-schema";
import { formatMoney } from "@/lib/finance/money";
import { InvoiceEditor, Preview, SendModal } from "./invoice-editor";
import { FIN, StatusPill, errText, today, useFinanceRights } from "./shared";

export type InvoiceFull = {
  id: string; number: string | null; status: string; baseStatus: string; customer: string; currency: string; total: number; totalInr: number; amountPaid: number; balance: number; daysOverdue: number;
  invoiceDate: string; dueDate: string; sentTo: string; sentAt: string | null; viewedAt: string | null; reminderCount: number; lastReminderAt: string | null; voidReason: string; voidedAt: string | null;
  doc: InvoiceDoc; totals: InvoiceTotals; publicUrl: string; aiGenerated: boolean;
  payments: { id: string; amount: number; tdsAmount: number; paidOn: string; method: string; reference: string; status: string; maker: string; checker: string; voidReason: string }[];
};

export function InvoiceDetail({ id }: { id: string }) {
  const q = useQuery({ queryKey: [FIN, "invoice", id], queryFn: () => api.get<{ item: InvoiceFull }>(`${FIN}/invoices/${id}`).then((r) => r.item) });
  if (q.isLoading) return <div className="space-y-4"><Skeleton className="h-20 rounded-2xl" /><Skeleton className="h-[32rem] rounded-2xl" /></div>;
  if (q.isError || !q.data) return <Card><ErrorState message={errText(q.error)} onRetry={() => q.refetch()} /></Card>;
  const inv = q.data;
  if (!inv.number && inv.baseStatus === "DRAFT") return <InvoiceEditor draftId={id} />;
  return <Issued inv={inv} />;
}

function Issued({ inv }: { inv: InvoiceFull }) {
  const qc = useQueryClient();
  const { manage } = useFinanceRights();
  const [theme, setTheme] = React.useState<"light" | "dark">("light");
  const [pay, setPay] = React.useState(false);
  const [mail, setMail] = React.useState<null | "send" | "remind">(null);
  const [cancel, setCancel] = React.useState(false);
  const open = ["SENT", "VIEWED", "PARTIALLY_PAID", "OVERDUE"].includes(inv.status);
  const refresh = () => { qc.invalidateQueries({ queryKey: [FIN] }); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin/finance?tab=invoices" className="mb-1 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden />All invoices</Link>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight">{inv.number}<StatusPill status={inv.status} />{inv.daysOverdue > 0 && <Badge tone="red">{inv.daysOverdue} days overdue</Badge>}</h1>
          <p className="mt-1 text-sm text-muted">{inv.customer} · {fmtDate(inv.invoiceDate)} · due {fmtDate(inv.dueDate)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`${FIN}/invoices/${inv.id}/pdf`} download><Button variant="secondary"><Download className="h-4 w-4" aria-hidden />Download PDF</Button></a>
          {manage && inv.status !== "CANCELLED" && <Button variant="secondary" onClick={() => setMail("send")}><Mail className="h-4 w-4" aria-hidden />{inv.sentAt ? "Send again" : "Send by e-mail"}</Button>}
          {manage && open && <Button variant="secondary" onClick={() => setMail("remind")}><BellRing className="h-4 w-4" aria-hidden />Send reminder</Button>}
          {manage && open && <Button onClick={() => setPay(true)}><CreditCard className="h-4 w-4" aria-hidden />Record payment</Button>}
          {manage && inv.status !== "CANCELLED" && <Button variant="ghost" onClick={() => setCancel(true)}><Ban className="h-4 w-4" aria-hidden />Cancel</Button>}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="lg:h-[calc(100dvh-14rem)] lg:min-h-[30rem]"><Preview doc={inv.doc} totals={inv.totals} number={inv.number} theme={theme} setTheme={setTheme} amountPaid={inv.amountPaid.toFixed(2)} status={inv.status} /></div>
        <div className="space-y-4 lg:h-[calc(100dvh-14rem)] lg:min-h-[30rem] lg:overflow-y-auto lg:pr-1">
          <Card>
            <CardHeader title="Amounts" />
            <dl className="grid grid-cols-3 gap-3 p-5 text-sm">
              <div><dt className="text-xs text-muted">Invoice total</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">{formatMoney(inv.total, inv.currency)}</dd></div>
              <div><dt className="text-xs text-muted">Received</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums text-ok">{formatMoney(inv.amountPaid, inv.currency)}</dd></div>
              <div><dt className="text-xs text-muted">Balance due</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">{formatMoney(inv.balance, inv.currency)}</dd></div>
            </dl>
          </Card>

          <Card>
            <CardHeader title="Timeline" />
            <ul className="space-y-2 p-5 text-sm">
              <li>Issued {fmtDate(inv.invoiceDate)}{inv.aiGenerated && <Badge tone="brand" className="ml-2">AI-drafted</Badge>}</li>
              <li className={inv.sentAt ? "" : "text-muted"}>{inv.sentAt ? `E-mailed to ${inv.sentTo} on ${fmtDateTime(inv.sentAt)}` : "Not e-mailed yet"}</li>
              <li className={inv.viewedAt ? "" : "text-muted"}>{inv.viewedAt ? `Opened by the customer on ${fmtDateTime(inv.viewedAt)}` : "Not opened by the customer yet"}</li>
              {inv.reminderCount > 0 && <li>{inv.reminderCount} reminder{inv.reminderCount > 1 ? "s" : ""} sent{inv.lastReminderAt ? `, last on ${fmtDateTime(inv.lastReminderAt)}` : ""}</li>}
              {inv.status === "CANCELLED" && <li className="text-bad">Cancelled{inv.voidReason ? `: ${inv.voidReason}` : ""}</li>}
            </ul>
            {inv.publicUrl && inv.status !== "CANCELLED" && <div className="px-5 pb-5"><Button size="sm" variant="secondary" onClick={() => { navigator.clipboard?.writeText(inv.publicUrl); toast.success("Customer link copied"); }}><Copy className="h-4 w-4" aria-hidden />Copy customer link</Button></div>}
          </Card>

          <Card>
            <CardHeader title="Payments" />
            {inv.payments.length === 0 ? <p className="p-5 text-sm text-muted">No payments recorded yet.</p> : (
              <ul className="divide-y divide-line p-2">
                {inv.payments.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-sm">
                    <div><p className="font-medium tabular-nums">{formatMoney(p.amount, inv.currency)}{p.tdsAmount > 0 && <span className="font-normal text-muted"> + TDS {formatMoney(p.tdsAmount, inv.currency)}</span>}</p>
                      <p className="text-xs text-muted">{fmtDate(p.paidOn)} · {p.method.replace(/_/g, " ").toLowerCase()}{p.reference && ` · ${p.reference}`} · by {p.maker}{p.checker && p.checker !== p.maker ? `, approved by ${p.checker}` : ""}</p>
                      {p.voidReason && <p className="text-xs text-bad">Voided: {p.voidReason}</p>}</div>
                    <StatusPill status={p.status} />
                  </li>
                ))}
              </ul>
            )}
            {inv.payments.some((p) => p.status === "PENDING_APPROVAL") && <p className="px-5 pb-4 text-xs text-warn">A payment above the approval limit needs a second person to approve it (Bills tab, &quot;Payments awaiting a second approver&quot;).</p>}
          </Card>
        </div>
      </div>

      <PaymentModal open={pay} onClose={() => setPay(false)} inv={inv} onDone={refresh} />
      <SendModal open={mail !== null} onClose={() => setMail(null)} invoiceId={inv.id} defaultTo={inv.sentTo || inv.doc.billTo.email} reminder={mail === "remind"} onDone={() => { setMail(null); refresh(); }} />
      <CancelModal open={cancel} onClose={() => setCancel(false)} inv={inv} onDone={refresh} />
    </div>
  );
}

function PaymentModal({ open, onClose, inv, onDone }: { open: boolean; onClose: () => void; inv: InvoiceFull; onDone: () => void }) {
  const accounts = useQuery({ queryKey: [FIN, "invoice-meta"], enabled: open, queryFn: () => api.get<{ accounts: { id: string; name: string; kind: string }[] }>(`${FIN}/invoice-meta`) });
  const [v, setV] = React.useState({ amount: "", tdsAmount: "", paidOn: today(), method: "BANK_TRANSFER", reference: "", note: "", bankAccountId: "" });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  // eslint-disable-next-line react-hooks/set-state-in-effect
  React.useEffect(() => { if (open) { setV((x) => ({ ...x, amount: String(inv.balance), tdsAmount: "", reference: "", note: "" })); setErrors({}); } }, [open, inv.balance]);
  const set = (k: string, val: string) => { setV((x) => ({ ...x, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };
  const m = useMutation({
    mutationFn: () => api.post<{ item: InvoiceFull }>(`${FIN}/invoices/${inv.id}/payments`, { ...v, tdsAmount: v.tdsAmount || "0", bankAccountId: v.bankAccountId || null }),
    onSuccess: (r) => { const pending = r.item.payments[0]?.status === "PENDING_APPROVAL"; toast.success(pending ? "Recorded. It needs a second person to approve it." : "Payment recorded"); onDone(); onClose(); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errText(e)); },
  });
  return (
    <Modal open={open} onClose={onClose} title={`Record payment for ${inv.number}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Record payment</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`Amount received (${inv.currency})`} required error={errors.amount} hint={`Balance due ${formatMoney(inv.balance, inv.currency)}`}><Input value={v.amount} onChange={(e) => set("amount", e.target.value)} inputMode="decimal" /></Field>
        <Field label="TDS deducted by the customer" error={errors.tdsAmount} hint="Counts towards the invoice and is tracked as a TDS receivable."><Input value={v.tdsAmount} onChange={(e) => set("tdsAmount", e.target.value)} inputMode="decimal" /></Field>
        <Field label="Received on" required error={errors.paidOn}><Input type="date" value={v.paidOn} max={today()} onChange={(e) => set("paidOn", e.target.value)} /></Field>
        <Field label="Method"><Select value={v.method} onChange={(e) => set("method", e.target.value)}>{["BANK_TRANSFER", "UPI", "CARD", "CASH", "CHEQUE"].map((x) => <option key={x} value={x}>{x.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</option>)}</Select></Field>
        <Field label="Reference / UTR" error={errors.reference}><Input value={v.reference} onChange={(e) => set("reference", e.target.value)} /></Field>
        <Field label="Bank or cash account" hint="Adds the receipt to the bank book."><Select value={v.bankAccountId} onChange={(e) => set("bankAccountId", e.target.value)}><option value="">Do not add to the bank book</option>{accounts.data?.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
        <div className="sm:col-span-2"><Field label="Note"><Textarea rows={2} value={v.note} onChange={(e) => set("note", e.target.value)} /></Field></div>
      </div>
    </Modal>
  );
}

function CancelModal({ open, onClose, inv, onDone }: { open: boolean; onClose: () => void; inv: InvoiceFull; onDone: () => void }) {
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect
  React.useEffect(() => { if (open) { setReason(""); setErr(""); } }, [open]);
  const m = useMutation({
    mutationFn: () => api.post(`${FIN}/invoices/${inv.id}/cancel`, { reason }),
    onSuccess: () => { toast.success(`${inv.number} cancelled`); onDone(); onClose(); },
    onError: (e) => { setErr(errText(e)); },
  });
  return (
    <Modal open={open} onClose={onClose} title={`Cancel ${inv.number}`} footer={<><Button variant="secondary" onClick={onClose}>Keep invoice</Button><Button variant="danger" loading={m.isPending} disabled={reason.trim().length < 3} onClick={() => m.mutate()}>Cancel invoice</Button></>}>
      <p className="mb-3 text-sm text-muted">The invoice stays on record with its number (numbers are never reused) and its tax entries are excluded from the GST ledger. Payments must be voided first.</p>
      <Field label="Reason" required error={err}><Textarea rows={3} value={reason} onChange={(e) => { setReason(e.target.value); setErr(""); }} maxLength={300} /></Field>
    </Modal>
  );
}
