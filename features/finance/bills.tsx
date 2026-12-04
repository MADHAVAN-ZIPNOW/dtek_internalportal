"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Check, CircleDollarSign, Clock, Paperclip, Plus, Receipt, X } from "lucide-react";
import { Badge, Button, Card, CardHeader, Drawer, Field, Input, Modal, Select, Skeleton, Stat, Textarea } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api, ApiError, uploadFile } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { D } from "@/lib/finance/money";
import { billTax, tdsAmount } from "@/lib/finance/ops";
import { FIN, isoDay, money, rupee, StatusPill, TabError, TabLoading, errText, today, useFinanceRights } from "./shared";

/* ------------------------------------------------------------------ shared pieces (also used by Expenses and Bank) */

/** Asks for a reason (at least 3 characters) before something is voided. Nothing in Finance is ever deleted. */
export function ReasonDialog({ title, text, confirmLabel = "Void", busy, onClose, onConfirm }: { title: string; text: string; confirmLabel?: string; busy?: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const bad = reason.trim().length < 3;
  return (
    <Modal open onClose={onClose} title={title} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" loading={busy} onClick={() => (bad ? setTouched(true) : onConfirm(reason.trim()))}>{confirmLabel}</Button></>}>
      <p className="mb-3 text-sm text-muted">{text}</p>
      <Field label="Reason" required error={touched && bad ? "Give a reason (at least 3 characters)" : undefined}><Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus /></Field>
    </Modal>
  );
}

type Account = { id: string; name: string; kind: string };
const METHODS = ["BANK_TRANSFER", "UPI", "CARD", "CASH", "CHEQUE"];

/** Record a payment out (to a vendor or an employee). Above the approval limit it waits for a second person. */
export function PaymentForm({ title, endpoint, defaultAmount, maxAmount, onClose }: { title: string; endpoint: string; defaultAmount: number; maxAmount?: number; onClose: () => void }) {
  const qc = useQueryClient();
  const accounts = useQuery({ queryKey: [FIN, "bank", "accounts"], queryFn: () => api.get<{ items: (Account & { active: boolean })[] }>(`${FIN}/bank/accounts`).then((r) => r.items.filter((a) => a.active)) });
  const [v, setV] = React.useState({ amount: String(defaultAmount), paidOn: today(), method: "BANK_TRANSFER", reference: "", note: "", bankAccountId: "" });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const set = (k: string, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };
  const m = useMutation({
    mutationFn: () => api.post<{ awaitingApproval: boolean }>(endpoint, { ...v, bankAccountId: v.bankAccountId || null }),
    onSuccess: (r) => { toast.success(r.awaitingApproval ? "Payment saved: waiting for a second person to approve it" : "Payment recorded"); qc.invalidateQueries({ queryKey: [FIN] }); onClose(); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errText(e)); },
  });
  const submit = () => {
    const er: Record<string, string> = {};
    if (!(Number(v.amount) > 0)) er.amount = "Enter an amount";
    else if (maxAmount !== undefined && Number(v.amount) > maxAmount + 0.001) er.amount = `At most ${money(maxAmount)}`;
    if (!v.paidOn) er.paidOn = "Enter a date";
    setErrors(er);
    if (!Object.keys(er).length) m.mutate();
  };
  return (
    <Modal open onClose={onClose} title={title} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>Record payment</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (₹)" required error={errors.amount}><Input inputMode="decimal" value={v.amount} onChange={(e) => set("amount", e.target.value)} /></Field>
        <Field label="Paid on" required error={errors.paidOn}><Input type="date" value={v.paidOn} onChange={(e) => set("paidOn", e.target.value)} /></Field>
        <Field label="Method" error={errors.method}><Select value={v.method} onChange={(e) => set("method", e.target.value)}>{METHODS.map((x) => <option key={x} value={x}>{x.replace("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</option>)}</Select></Field>
        <Field label="Reference / UTR" error={errors.reference}><Input value={v.reference} onChange={(e) => set("reference", e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Paid from" error={errors.bankAccountId} hint="Optional. Choose an account to add the line to its cash book automatically.">
          <Select value={v.bankAccountId} onChange={(e) => set("bankAccountId", e.target.value)} disabled={accounts.isLoading}><option value="">Not recorded in the cash book</option>{accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        </Field></div>
        <div className="sm:col-span-2"><Field label="Note" error={errors.note}><Input value={v.note} onChange={(e) => set("note", e.target.value)} maxLength={300} /></Field></div>
      </div>
    </Modal>
  );
}

type Pending = { id: string; direction: "IN" | "OUT"; amount: number; paidOn: string; document: string; party: string; makerName: string; canApprove: boolean; method: string };

/** Payments waiting for a second approver (both directions). The maker can never approve their own payment. */
export function PendingPayments() {
  const qc = useQueryClient();
  const { approve } = useFinanceRights();
  const q = useQuery({ queryKey: [FIN, "payments", "pending"], queryFn: () => api.get<{ items: Pending[] }>(`${FIN}/payments/pending`).then((r) => r.items) });
  const decide = useMutation({
    mutationFn: (a: { id: string; ok: boolean }) => api.post(`${FIN}/payments/${a.id}/${a.ok ? "approve" : "reject"}`, {}),
    onSuccess: (_r, a) => { toast.success(a.ok ? "Payment approved" : "Payment rejected"); qc.invalidateQueries({ queryKey: [FIN] }); },
    onError: (e) => toast.error(errText(e)),
  });
  if (q.isLoading) return <Skeleton className="h-20 rounded-2xl" />;
  if (q.isError) return <Card className="p-4 text-sm text-bad">{errText(q.error)} <button className="underline" onClick={() => q.refetch()}>Retry</button></Card>;
  if (!q.data?.length) return null;
  return (
    <Card className="border-amber-500/40">
      <CardHeader title="Payments awaiting a second approver" subtitle="Above the approval limit, someone other than the person who entered the payment must approve it." />
      <ul className="divide-y divide-line px-2 pb-2">
        {q.data.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 text-sm">
            <div>
              <p className="font-medium"><Badge tone={p.direction === "IN" ? "green" : "amber"}>{p.direction === "IN" ? "Received" : "Paid out"}</Badge> <span className="ml-1">{money(p.amount)}</span> <span className="font-normal text-muted">· {p.document} · {p.party}</span></p>
              <p className="text-xs text-muted">Entered by {p.makerName || "someone"} · {fmtDate(p.paidOn)}</p>
            </div>
            {approve && (
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={!p.canApprove || decide.isPending} title={p.canApprove ? undefined : "You entered this payment: a second person must approve it"} onClick={() => decide.mutate({ id: p.id, ok: false })}><X className="h-4 w-4" aria-hidden />Reject</Button>
                <Button size="sm" disabled={!p.canApprove || decide.isPending} title={p.canApprove ? undefined : "You entered this payment: a second person must approve it"} onClick={() => decide.mutate({ id: p.id, ok: true })}><Check className="h-4 w-4" aria-hidden />Approve</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ------------------------------------------------------------------ bills */

type VendorOpt = { id: string; name: string; code: string; stateCode: string; paymentTermsDays: number; tdsSection: string; tdsRate: number };
type Bill = {
  id: string; number: string; vendorId: string; vendorName: string; vendorBillNo: string; billDate: string; dueDate: string; category: string; departmentId: string | null; department: string; project: string;
  taxable: number; cgst: number; sgst: number; igst: number; total: number; itcEligible: boolean; tdsSection: string; tdsAmount: number; amountPaid: number; attachmentUrl: string; notes: string;
  status: string; outstanding: number; overdue: boolean; dueSoon: boolean; createdById: string; approverId: string | null; voidReason: string;
};
type BillsData = {
  items: Bill[];
  summary: { payablesDue: number; dueThisWeek: number; overdue: number; paidThisMonth: number };
  options: { departments: { id: string; name: string }[]; vendors: VendorOpt[]; accounts: Account[]; companyState: string; approvalLimit: number };
};
type BillDetail = { item: Bill & { payments: { id: string; amount: number; paidOn: string; method: string; reference: string; status: string }[] } };
const CATEGORIES = ["General", "Salaries & benefits", "Rent & utilities", "Software & subscriptions", "Hardware & equipment", "Travel", "Marketing", "Professional fees", "Training", "Office supplies", "Insurance", "Taxes & compliance", "Other"];
const GST_RATES = ["0", "5", "12", "18", "28"];

function BillForm({ bill, data, onClose }: { bill: Bill | null; data: BillsData; onClose: () => void }) {
  const qc = useQueryClient();
  const vendors = data.options.vendors;
  const [v, setV] = React.useState({
    vendorId: bill?.vendorId ?? "", vendorBillNo: bill?.vendorBillNo ?? "", billDate: isoDay(bill?.billDate) || today(), dueDate: isoDay(bill?.dueDate), category: bill?.category ?? "General",
    departmentId: bill?.departmentId ?? "", project: bill?.project ?? "", taxable: bill ? String(bill.taxable) : "", gstRate: "18", cgst: bill ? String(bill.cgst) : "0", sgst: bill ? String(bill.sgst) : "0", igst: bill ? String(bill.igst) : "0",
    itcEligible: bill?.itcEligible ?? true, tdsSection: bill?.tdsSection ?? "", tdsAmount: bill ? String(bill.tdsAmount) : "0", attachmentUrl: bill?.attachmentUrl ?? "", notes: bill?.notes ?? "",
  });
  const [manualTax, setManualTax] = React.useState(!!bill);       // an existing bill keeps its figures until "Recalculate"
  const [manualDue, setManualDue] = React.useState(!!bill);
  const [manualTds, setManualTds] = React.useState(!!bill);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [uploading, setUploading] = React.useState(false);
  const vendor = vendors.find((x) => x.id === v.vendorId);
  const set = (k: string, val: string | boolean) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };

  // defaults follow the vendor, the amount and the GST rate until the person types over them
  React.useEffect(() => {
    setV((p) => {
      const next = { ...p };
      if (!manualTax) { const t = billTax(D(p.taxable || 0), p.gstRate, vendor?.stateCode ?? "", data.options.companyState); next.cgst = t.cgst; next.sgst = t.sgst; next.igst = t.igst; }
      if (!manualDue && p.billDate) { const d = new Date(`${p.billDate}T00:00:00`); d.setDate(d.getDate() + (vendor?.paymentTermsDays ?? 30)); next.dueDate = isoDay(new Date(d.getTime() - d.getTimezoneOffset() * 60000)); }
      if (!manualTds) { next.tdsSection = vendor?.tdsSection ?? ""; next.tdsAmount = vendor && vendor.tdsRate > 0 && vendor.tdsSection ? tdsAmount(D(p.taxable || 0), vendor.tdsRate) : "0"; }
      return next;
    });
  }, [vendor, v.taxable, v.gstRate, v.billDate, manualTax, manualDue, manualTds, data.options.companyState]);

  const total = D(v.taxable || 0).plus(D(v.cgst || 0)).plus(D(v.sgst || 0)).plus(D(v.igst || 0));
  const m = useMutation({
    mutationFn: () => {
      const body = { ...v, departmentId: v.departmentId || null, dueDate: v.dueDate || undefined };
      return bill ? api.patch(`${FIN}/bills/${bill.id}`, body) : api.post(`${FIN}/bills`, body);
    },
    onSuccess: () => { toast.success(bill ? "Bill updated" : "Bill added: waiting for approval"); qc.invalidateQueries({ queryKey: [FIN] }); onClose(); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errText(e)); },
  });
  const submit = () => {
    const er: Record<string, string> = {};
    if (!v.vendorId) er.vendorId = "Choose a vendor";
    if (!(Number(v.taxable) > 0)) er.taxable = "Enter the amount before tax";
    if (!v.billDate) er.billDate = "Enter the bill date";
    setErrors(er);
    if (!Object.keys(er).length) m.mutate();
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(pdf|png|jpe?g|webp)$/i.test(f.name)) { setErrors((e) => ({ ...e, attachmentUrl: "Use a PDF or an image" })); return; }
    setUploading(true);
    try { const r = await uploadFile(f); set("attachmentUrl", r.url); } catch (e) { setErrors((x) => ({ ...x, attachmentUrl: errText(e) })); } finally { setUploading(false); }
  };
  const money2 = (s: string) => (name: string) => (e: React.ChangeEvent<HTMLInputElement>) => { s === "tax" ? setManualTax(true) : setManualTds(true); set(name, e.target.value); };
  return (
    <Modal open wide onClose={onClose} title={bill ? `Edit ${bill.number}` : "Add vendor bill"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>{bill ? "Save changes" : "Add bill"}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Vendor" required error={errors.vendorId}><Select value={v.vendorId} onChange={(e) => set("vendorId", e.target.value)}><option value="">Choose a vendor</option>{vendors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        <Field label="Vendor's bill number" error={errors.vendorBillNo}><Input value={v.vendorBillNo} onChange={(e) => set("vendorBillNo", e.target.value)} /></Field>
        <Field label="Bill date" required error={errors.billDate}><Input type="date" value={v.billDate} onChange={(e) => set("billDate", e.target.value)} /></Field>
        <Field label="Due date" error={errors.dueDate} hint={vendor ? `Vendor terms: ${vendor.paymentTermsDays} days` : undefined}><Input type="date" value={v.dueDate} onChange={(e) => { setManualDue(true); set("dueDate", e.target.value); }} /></Field>
        <Field label="Amount before tax (₹)" required error={errors.taxable}><Input inputMode="decimal" value={v.taxable} onChange={(e) => set("taxable", e.target.value)} /></Field>
        <Field label="GST rate" hint="Works out the tax below"><Select value={v.gstRate} onChange={(e) => { setManualTax(false); set("gstRate", e.target.value); }}>{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</Select></Field>
        <Field label="CGST (₹)" error={errors.cgst}><Input inputMode="decimal" value={v.cgst} onChange={money2("tax")("cgst")} /></Field>
        <Field label="SGST (₹)" error={errors.sgst}><Input inputMode="decimal" value={v.sgst} onChange={money2("tax")("sgst")} /></Field>
        <Field label="IGST (₹)" error={errors.igst} hint={manualTax ? undefined : vendor?.stateCode && vendor.stateCode !== data.options.companyState ? "Vendor is in another state, so IGST applies" : "Same state: CGST + SGST"}><Input inputMode="decimal" value={v.igst} onChange={money2("tax")("igst")} /></Field>
        <div className="flex items-end justify-between gap-3 rounded-xl border border-line bg-surface2/50 px-4 py-2.5 text-sm"><span className="text-muted">Bill total</span><span className="text-lg font-semibold">{rupee(total.toNumber())}</span></div>
        <Field label="TDS section" error={errors.tdsSection}><Input value={v.tdsSection} onChange={(e) => { setManualTds(true); set("tdsSection", e.target.value); }} placeholder="194J" /></Field>
        <Field label="TDS to deduct (₹)" error={errors.tdsAmount} hint="Set from the vendor's TDS rate. You can change it."><Input inputMode="decimal" value={v.tdsAmount} onChange={money2("tds")("tdsAmount")} /></Field>
        <Field label="Category" error={errors.category}><Select value={v.category} onChange={(e) => set("category", e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Department" error={errors.departmentId}><Select value={v.departmentId} onChange={(e) => set("departmentId", e.target.value)}><option value="">None</option>{data.options.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label="Project" error={errors.project}><Input value={v.project} onChange={(e) => set("project", e.target.value)} /></Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={v.itcEligible} onChange={(e) => set("itcEligible", e.target.checked)} />GST can be claimed as input tax credit</label>
        <div className="sm:col-span-2"><Field label="Attachment" error={errors.attachmentUrl} hint="PDF or image of the vendor's bill">
          <div className="flex flex-wrap items-center gap-3"><input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" aria-label="Attach the bill" onChange={(e) => upload(e.target.files?.[0])} className="text-sm" />
            {uploading && <span className="text-xs text-muted">Uploading…</span>}{v.attachmentUrl && !uploading && <a className="inline-flex items-center gap-1 text-sm text-brand underline" href={v.attachmentUrl} target="_blank" rel="noreferrer"><Paperclip className="h-3.5 w-3.5" aria-hidden />Attached</a>}</div>
        </Field></div>
        <div className="sm:col-span-2"><Field label="Notes" error={errors.notes}><Input value={v.notes} onChange={(e) => set("notes", e.target.value)} maxLength={500} /></Field></div>
        {bill && <div className="sm:col-span-2"><Button variant="ghost" size="sm" onClick={() => { setManualTax(false); setManualDue(false); setManualTds(false); }}>Recalculate tax, due date and TDS from the vendor</Button></div>}
      </div>
    </Modal>
  );
}

function BillDrawer({ id, data, onClose, onEdit }: { id: string; data: BillsData; onClose: () => void; onEdit: (b: Bill) => void }) {
  const qc = useQueryClient();
  const { uid, manage, approve } = useFinanceRights();
  const q = useQuery({ queryKey: [FIN, "bills", id], queryFn: () => api.get<BillDetail>(`${FIN}/bills/${id}`).then((r) => r.item) });
  const b = q.data;
  const [pay, setPay] = React.useState(false);
  const [voidBill, setVoidBill] = React.useState(false);
  const [voidPay, setVoidPay] = React.useState<string | null>(null);
  const done = (msg: string) => { toast.success(msg); qc.invalidateQueries({ queryKey: [FIN] }); };
  const approveM = useMutation({ mutationFn: () => api.post(`${FIN}/bills/${id}/approve`, {}), onSuccess: () => done("Bill approved"), onError: (e) => toast.error(errText(e)) });
  const voidM = useMutation({ mutationFn: (reason: string) => api.post(`${FIN}/bills/${id}/void`, { reason }), onSuccess: () => { done("Bill voided"); setVoidBill(false); }, onError: (e) => toast.error(errText(e)) });
  const voidPayM = useMutation({ mutationFn: (reason: string) => api.post(`${FIN}/payments/${voidPay}/void`, { reason }), onSuccess: () => { done("Payment voided"); setVoidPay(null); }, onError: (e) => toast.error(errText(e)) });
  const mine = !!b && b.createdById === uid;
  const needsOther = !!b && b.total > data.options.approvalLimit;
  const outstanding = b ? Math.max(0, b.total - b.tdsAmount - b.amountPaid) : 0;
  return (
    <Drawer open onClose={onClose} title={b?.number ?? "Bill"}>
      {q.isLoading && <Skeleton className="h-40" />}
      {q.isError && <p className="text-sm text-bad">{errText(q.error)}</p>}
      {b && (
        <div className="space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-2"><h3 className="text-lg font-semibold">{b.vendorName ?? ""}</h3><StatusPill status={b.status} />{b.status !== "PAID" && b.status !== "VOID" && b.outstanding > 0 && b.overdue && <Badge tone="red">Overdue</Badge>}</div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-muted">Vendor bill no.</dt><dd>{b.vendorBillNo || "–"}</dd></div><div><dt className="text-xs text-muted">Category</dt><dd>{b.category}</dd></div>
              <div><dt className="text-xs text-muted">Bill date</dt><dd>{fmtDate(b.billDate)}</dd></div><div><dt className="text-xs text-muted">Due</dt><dd className={b.overdue ? "text-bad" : ""}>{fmtDate(b.dueDate)}</dd></div>
              <div><dt className="text-xs text-muted">Before tax</dt><dd>{money(b.taxable)}</dd></div><div><dt className="text-xs text-muted">GST</dt><dd>{money(b.cgst + b.sgst + b.igst)}</dd></div>
              <div><dt className="text-xs text-muted">TDS {b.tdsSection && `(${b.tdsSection})`}</dt><dd>{money(b.tdsAmount)}</dd></div><div><dt className="text-xs text-muted">Total</dt><dd className="font-semibold">{money(b.total)}</dd></div>
              <div><dt className="text-xs text-muted">Paid</dt><dd>{money(b.amountPaid)}</dd></div><div><dt className="text-xs text-muted">Outstanding</dt><dd className="font-semibold">{money(outstanding)}</dd></div>
              {b.project && <div><dt className="text-xs text-muted">Project</dt><dd>{b.project}</dd></div>}
              <div><dt className="text-xs text-muted">Input tax credit</dt><dd>{b.itcEligible ? "Claimable" : "Not claimable"}</dd></div>
            </dl>
            {b.attachmentUrl && <a href={b.attachmentUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm text-brand underline"><Paperclip className="h-3.5 w-3.5" aria-hidden />Open the vendor&apos;s bill</a>}
            {b.status === "VOID" && <p className="mt-3 rounded-lg bg-surface2 p-3 text-sm text-muted">Voided: {b.voidReason}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {manage && b.status === "PENDING_APPROVAL" && <Button variant="secondary" size="sm" onClick={() => onEdit(b)}>Edit</Button>}
            {approve && b.status === "PENDING_APPROVAL" && (
              <Button size="sm" loading={approveM.isPending} disabled={needsOther && mine} title={needsOther && mine ? "Above the approval limit a second person must approve" : undefined} onClick={() => approveM.mutate()}><Check className="h-4 w-4" aria-hidden />Approve</Button>
            )}
            {manage && ["APPROVED", "PARTIALLY_PAID"].includes(b.status) && outstanding > 0 && <Button size="sm" onClick={() => setPay(true)}><CircleDollarSign className="h-4 w-4" aria-hidden />Record payment</Button>}
            {manage && b.status !== "VOID" && b.amountPaid === 0 && <Button variant="danger" size="sm" onClick={() => setVoidBill(true)}>Void</Button>}
          </div>
          {needsOther && mine && b.status === "PENDING_APPROVAL" && <p className="text-xs text-warn">This bill is above the {money(data.options.approvalLimit)} approval limit and you entered it, so a second person must approve it.</p>}
          <section>
            <h4 className="mb-3 text-sm font-semibold">Payments</h4>
            {b.payments.length === 0 && <p className="text-sm text-muted">No payments yet.</p>}
            <ul className="space-y-2">
              {b.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm">
                  <div><p className="font-medium">{money(p.amount)} <span className="font-normal text-muted">· {fmtDate(p.paidOn)}{p.reference && ` · ${p.reference}`}</span></p><StatusPill status={p.status} /></div>
                  {manage && p.status === "POSTED" && <Button size="sm" variant="ghost" onClick={() => setVoidPay(p.id)}>Void</Button>}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
      {pay && b && <PaymentForm title={`Pay ${b.vendorName ?? ""} (${b.number})`} endpoint={`${FIN}/bills/${id}/payments`} defaultAmount={outstanding} maxAmount={outstanding} onClose={() => setPay(false)} />}
      {voidBill && <ReasonDialog title="Void this bill" text="A voided bill stays on the audit trail and its input tax credit and TDS are removed from the totals. This cannot be undone." busy={voidM.isPending} onClose={() => setVoidBill(false)} onConfirm={(r) => voidM.mutate(r)} />}
      {voidPay && <ReasonDialog title="Void this payment" text="The amount goes back onto the bill and the cash-book line is voided." busy={voidPayM.isPending} onClose={() => setVoidPay(null)} onConfirm={(r) => voidPayM.mutate(r)} />}
    </Drawer>
  );
}

export function Bills() {
  const { manage } = useFinanceRights();
  const q = useQuery({ queryKey: [FIN, "bills"], queryFn: () => api.get<BillsData>(`${FIN}/bills`) });
  const [form, setForm] = React.useState<{ bill: Bill | null } | null>(null);
  const [sel, setSel] = React.useState<string | null>(null);
  if (q.isLoading) return <TabLoading />;
  if (q.isError || !q.data) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data;
  const cols: Column<Bill>[] = [
    { key: "number", header: "Bill", sortValue: (r) => r.number, cell: (r) => <div><p className="font-mono text-xs font-medium text-brand">{r.number}</p><p className="text-xs text-muted">{r.vendorBillNo || "–"}</p></div>, csv: (r) => r.number },
    { key: "vendor", header: "Vendor", sortValue: (r) => r.vendorName, cell: (r) => <div><p className="font-medium text-ink">{r.vendorName}</p><p className="text-xs text-muted">{r.category}{r.department && ` · ${r.department}`}</p></div>, csv: (r) => r.vendorName },
    { key: "dueDate", header: "Due", sortValue: (r) => new Date(r.dueDate), cell: (r) => <span className={r.overdue ? "font-medium text-bad" : r.dueSoon ? "font-medium text-warn" : ""}>{fmtDate(r.dueDate)}{r.overdue && " · overdue"}{r.dueSoon && " · this week"}</span>, csv: (r) => fmtDate(r.dueDate) },
    { key: "total", header: "Total", className: "text-right", sortValue: (r) => r.total, cell: (r) => <span className="font-medium">{money(r.total)}</span>, csv: (r) => r.total },
    { key: "outstanding", header: "Outstanding", className: "text-right", hideOnMobile: true, sortValue: (r) => r.outstanding, cell: (r) => money(r.outstanding), csv: (r) => r.outstanding },
    { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusPill status={r.status} />, csv: (r) => r.status },
  ];
  const vendorsInUse = [...new Map(d.items.map((b) => [b.vendorId, b.vendorName])).entries()];
  return (
    <div className="space-y-5">
      <PendingPayments />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Payables due" value={money(d.summary.payablesDue)} icon={<Receipt className="h-5 w-5" />} hint="Approved bills not yet paid" />
        <Stat label="Due this week" value={money(d.summary.dueThisWeek)} tone="amber" icon={<Clock className="h-5 w-5" />} hint="Next 7 days" />
        <Stat label="Overdue" value={money(d.summary.overdue)} tone={d.summary.overdue ? "red" : "green"} icon={<AlertTriangle className="h-5 w-5" />} hint="Past the due date" />
        <Stat label="Paid this month" value={money(d.summary.paidThisMonth)} tone="green" icon={<CircleDollarSign className="h-5 w-5" />} />
      </div>
      <DataTable
        rows={d.items} columns={cols} searchText={(r) => `${r.number} ${r.vendorName} ${r.vendorBillNo} ${r.category} ${r.project}`}
        filters={[
          { label: "Status", options: ["PENDING_APPROVAL", "APPROVED", "PARTIALLY_PAID", "PAID", "VOID"].map((s) => ({ value: s, label: s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) })), test: (r, v) => r.status === v },
          { label: "Vendor", options: vendorsInUse.map(([value, label]) => ({ value, label })), test: (r, v) => r.vendorId === v },
          { label: "Due", options: [{ value: "overdue", label: "Overdue" }, { value: "week", label: "Due this week" }], test: (r, v) => (v === "overdue" ? r.overdue : r.dueSoon) },
        ]}
        toolbar={manage ? <Button size="sm" onClick={() => setForm({ bill: null })}><Plus className="h-4 w-4" aria-hidden />Add bill</Button> : undefined}
        onRowClick={(r) => setSel(r.id)} exportName="bills"
        empty={{ title: "No bills yet", text: d.options.vendors.length ? "Add a vendor bill to start tracking payables." : "Add a vendor under Customers & vendors first, then add its bills.", action: manage && d.options.vendors.length ? <Button onClick={() => setForm({ bill: null })}>Add bill</Button> : undefined }}
      />
      {sel && !form && <BillDrawer id={sel} data={d} onClose={() => setSel(null)} onEdit={(b) => setForm({ bill: b })} />}
      {form && <BillForm bill={form.bill} data={d} onClose={() => { setForm(null); }} />}
    </div>
  );
}
