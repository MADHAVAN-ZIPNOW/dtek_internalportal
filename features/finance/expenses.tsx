"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, CircleDollarSign, Clock, Paperclip, Plus, Wallet, X } from "lucide-react";
import { Badge, Button, Drawer, Field, Input, Modal, Select, Skeleton, Stat, Textarea } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api, ApiError, uploadFile } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { FIN, isoDay, money, StatusPill, TabError, TabLoading, errText, today, useFinanceRights } from "./shared";
import { PaymentForm, ReasonDialog } from "./bills";

type Expense = {
  id: string; number: string; claimantId: string | null; claimantName: string; departmentId: string | null; department: string; project: string; category: string; vendorName: string; description: string;
  expenseDate: string; amount: number; gstAmount: number; receiptUrl: string; receiptName: string; status: string; reimbursable: boolean; decisionNote: string; paidOn: string | null; createdById: string; voidReason: string;
};
type Data = {
  items: Expense[];
  summary: { pending: { count: number; amount: number }; approvedUnpaid: { count: number; amount: number }; paidThisMonth: { count: number; amount: number } };
  options: { departments: { id: string; name: string }[]; people: { id: string; name: string }[]; approvalLimit: number };
};
const CATEGORIES = ["Salaries & benefits", "Rent & utilities", "Software & subscriptions", "Hardware & equipment", "Travel", "Meals & entertainment", "Marketing", "Professional fees", "Training", "Office supplies", "Insurance", "Taxes & compliance", "Other"];
const STATUSES = ["SUBMITTED", "APPROVED", "REJECTED", "PAID", "VOID"];

function ExpenseForm({ expense, data, onClose }: { expense: Expense | null; data: Data; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = React.useState({
    claimantId: expense?.claimantId ?? "", departmentId: expense?.departmentId ?? "", project: expense?.project ?? "", category: expense?.category ?? CATEGORIES[0]!, vendorName: expense?.vendorName ?? "",
    description: expense?.description ?? "", expenseDate: isoDay(expense?.expenseDate) || today(), amount: expense ? String(expense.amount) : "", gstAmount: expense ? String(expense.gstAmount) : "0",
    receiptUrl: expense?.receiptUrl ?? "", receiptName: expense?.receiptName ?? "",
  });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [uploading, setUploading] = React.useState(false);
  const set = (k: string, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };
  const m = useMutation({
    mutationFn: () => {
      const body = { ...v, claimantId: v.claimantId || null, departmentId: v.departmentId || null, reimbursable: !!v.claimantId };
      return expense ? api.patch(`${FIN}/expenses/${expense.id}`, body) : api.post(`${FIN}/expenses`, body);
    },
    onSuccess: () => { toast.success(expense ? "Expense updated" : "Expense added"); qc.invalidateQueries({ queryKey: [FIN] }); onClose(); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errText(e)); },
  });
  const submit = () => {
    const er: Record<string, string> = {};
    if (v.description.trim().length < 3) er.description = "Describe the expense";
    if (!(Number(v.amount) > 0)) er.amount = "Enter the amount";
    if (Number(v.gstAmount) > Number(v.amount)) er.gstAmount = "GST cannot be more than the amount";
    if (!v.expenseDate) er.expenseDate = "Enter the date";
    setErrors(er);
    if (!Object.keys(er).length) m.mutate();
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(pdf|png|jpe?g|webp)$/i.test(f.name)) { setErrors((e) => ({ ...e, receiptUrl: "Use a PDF or an image" })); return; }
    setUploading(true);
    try { const r = await uploadFile(f); setV((p) => ({ ...p, receiptUrl: r.url, receiptName: r.name })); setErrors((e) => ({ ...e, receiptUrl: "" })); } catch (e) { setErrors((x) => ({ ...x, receiptUrl: errText(e) })); } finally { setUploading(false); }
  };
  return (
    <Modal open wide onClose={onClose} title={expense ? `Edit ${expense.number}` : "Add expense or claim"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>{expense ? "Save changes" : "Add expense"}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Employee" error={errors.claimantId} hint="Leave empty for a company expense that nobody needs to be paid back for."><Select value={v.claimantId} onChange={(e) => set("claimantId", e.target.value)}><option value="">Company expense</option>{data.options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Date" required error={errors.expenseDate}><Input type="date" value={v.expenseDate} onChange={(e) => set("expenseDate", e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="What was it for?" required error={errors.description}><Input value={v.description} onChange={(e) => set("description", e.target.value)} maxLength={300} /></Field></div>
        <Field label="Category" required error={errors.category}><Select value={v.category} onChange={(e) => set("category", e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Paid to (vendor)" error={errors.vendorName}><Input value={v.vendorName} onChange={(e) => set("vendorName", e.target.value)} /></Field>
        <Field label="Department" error={errors.departmentId}><Select value={v.departmentId} onChange={(e) => set("departmentId", e.target.value)}><option value="">None</option>{data.options.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label="Project" error={errors.project}><Input value={v.project} onChange={(e) => set("project", e.target.value)} /></Field>
        <Field label="Amount (₹, including GST)" required error={errors.amount}><Input inputMode="decimal" value={v.amount} onChange={(e) => set("amount", e.target.value)} /></Field>
        <Field label="GST included (₹)" error={errors.gstAmount} hint="Claimed back as input tax credit when approved. Shared equally between CGST and SGST (employee claims are almost always within the same state)."><Input inputMode="decimal" value={v.gstAmount} onChange={(e) => set("gstAmount", e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Receipt" error={errors.receiptUrl} hint="PDF or image">
          <div className="flex flex-wrap items-center gap-3"><input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" aria-label="Attach the receipt" onChange={(e) => upload(e.target.files?.[0])} className="text-sm" />
            {uploading && <span className="text-xs text-muted">Uploading…</span>}{v.receiptUrl && !uploading && <a className="inline-flex items-center gap-1 text-sm text-brand underline" href={v.receiptUrl} target="_blank" rel="noreferrer"><Paperclip className="h-3.5 w-3.5" aria-hidden />{v.receiptName || "Receipt"}</a>}</div>
        </Field></div>
      </div>
    </Modal>
  );
}

function ExpenseDrawer({ expense: e, data, onClose, onEdit }: { expense: Expense; data: Data; onClose: () => void; onEdit: () => void }) {
  const qc = useQueryClient();
  const { uid, manage, approve } = useFinanceRights();
  const [rejecting, setRejecting] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [pay, setPay] = React.useState(false);
  const [voiding, setVoiding] = React.useState(false);
  const done = (msg: string) => { toast.success(msg); qc.invalidateQueries({ queryKey: [FIN] }); onClose(); };
  const decide = useMutation({
    mutationFn: (a: { decision: "APPROVE" | "REJECT"; note: string }) => api.post(`${FIN}/expenses/${e.id}/decision`, a),
    onSuccess: (_r, a) => done(a.decision === "APPROVE" ? "Expense approved" : "Expense rejected"), onError: (x) => toast.error(errText(x)),
  });
  const voidM = useMutation({ mutationFn: (reason: string) => api.post(`${FIN}/expenses/${e.id}/void`, { reason }), onSuccess: () => done("Expense voided"), onError: (x) => toast.error(errText(x)) });
  const needsOther = e.amount > data.options.approvalLimit;
  const mine = e.createdById === uid;
  return (
    <Drawer open onClose={onClose} title={e.number}>
      <div className="space-y-6">
        <div>
          <div className="flex flex-wrap items-center gap-2"><h3 className="text-lg font-semibold">{money(e.amount)}</h3><StatusPill status={e.status} />{!e.reimbursable && <Badge>Company expense</Badge>}</div>
          <p className="mt-1 text-sm">{e.description}</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-xs text-muted">Employee</dt><dd>{e.claimantName || "–"}</dd></div><div><dt className="text-xs text-muted">Date</dt><dd>{fmtDate(e.expenseDate)}</dd></div>
            <div><dt className="text-xs text-muted">Category</dt><dd>{e.category}</dd></div><div><dt className="text-xs text-muted">Paid to</dt><dd>{e.vendorName || "–"}</dd></div>
            <div><dt className="text-xs text-muted">Department</dt><dd>{e.department || "–"}</dd></div><div><dt className="text-xs text-muted">Project</dt><dd>{e.project || "–"}</dd></div>
            <div><dt className="text-xs text-muted">GST included</dt><dd>{money(e.gstAmount)}</dd></div>{e.paidOn && <div><dt className="text-xs text-muted">Paid on</dt><dd>{fmtDate(e.paidOn)}</dd></div>}
          </dl>
          {e.receiptUrl ? <a href={e.receiptUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm text-brand underline"><Paperclip className="h-3.5 w-3.5" aria-hidden />{e.receiptName || "Open receipt"}</a> : <p className="mt-3 text-xs text-warn">No receipt attached.</p>}
          {e.decisionNote && <p className="mt-3 rounded-lg bg-surface2 p-3 text-sm text-muted">Decision note: {e.decisionNote}</p>}
          {e.status === "VOID" && <p className="mt-3 rounded-lg bg-surface2 p-3 text-sm text-muted">Voided: {e.voidReason}</p>}
        </div>
        {e.status === "SUBMITTED" && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {manage && <Button variant="secondary" size="sm" onClick={onEdit}>Edit</Button>}
              {approve && <Button size="sm" loading={decide.isPending} disabled={needsOther && mine} title={needsOther && mine ? "Above the approval limit a second person must approve" : undefined} onClick={() => decide.mutate({ decision: "APPROVE", note: "" })}><Check className="h-4 w-4" aria-hidden />Approve</Button>}
              {approve && <Button variant="secondary" size="sm" onClick={() => setRejecting((x) => !x)}><X className="h-4 w-4" aria-hidden />Reject</Button>}
            </div>
            {approve && needsOther && mine && <p className="text-xs text-warn">This claim is above the {money(data.options.approvalLimit)} approval limit and you entered it, so a second person must approve it.</p>}
            {rejecting && (
              <div className="rounded-xl border border-line bg-surface2/50 p-4"><Field label="Reason for rejecting" required><Textarea value={note} onChange={(x) => setNote(x.target.value)} maxLength={300} /></Field>
                <Button className="mt-3" size="sm" variant="danger" loading={decide.isPending} disabled={note.trim().length < 3} onClick={() => decide.mutate({ decision: "REJECT", note: note.trim() })}>Reject claim</Button></div>
            )}
          </div>
        )}
        {e.status === "APPROVED" && approve && e.reimbursable && <Button size="sm" onClick={() => setPay(true)}><CircleDollarSign className="h-4 w-4" aria-hidden />Pay {e.claimantName || "claimant"}</Button>}
        {manage && ["SUBMITTED", "APPROVED", "REJECTED"].includes(e.status) && <div><Button variant="danger" size="sm" onClick={() => setVoiding(true)}>Void</Button></div>}
      </div>
      {pay && <PaymentForm title={`Pay ${e.claimantName} (${e.number})`} endpoint={`${FIN}/expenses/${e.id}/pay`} defaultAmount={e.amount} maxAmount={e.amount} onClose={() => { setPay(false); onClose(); }} />}
      {voiding && <ReasonDialog title="Void this expense" text="It stays on the audit trail, and any input tax credit from it is removed. This cannot be undone." busy={voidM.isPending} onClose={() => setVoiding(false)} onConfirm={(r) => voidM.mutate(r)} />}
    </Drawer>
  );
}

export function Expenses() {
  const { manage } = useFinanceRights();
  const q = useQuery({ queryKey: [FIN, "expenses"], queryFn: () => api.get<Data>(`${FIN}/expenses`) });
  const [form, setForm] = React.useState<{ expense: Expense | null } | null>(null);
  const [sel, setSel] = React.useState<string | null>(null);
  if (q.isLoading) return <div className="space-y-4"><TabLoading cards={3} /><Skeleton className="h-4 w-1/3" /></div>;
  if (q.isError || !q.data) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data;
  const selected = d.items.find((x) => x.id === sel);
  const cols: Column<Expense>[] = [
    { key: "number", header: "Claim", sortValue: (r) => r.number, cell: (r) => <span className="font-mono text-xs font-medium text-brand">{r.number}</span>, csv: (r) => r.number },
    { key: "what", header: "Expense", sortValue: (r) => r.description, cell: (r) => <div><p className="font-medium text-ink">{r.description}</p><p className="text-xs text-muted">{r.claimantName || "Company"} · {r.category}</p></div>, csv: (r) => r.description },
    { key: "date", header: "Date", hideOnMobile: true, sortValue: (r) => new Date(r.expenseDate), cell: (r) => fmtDate(r.expenseDate), csv: (r) => fmtDate(r.expenseDate) },
    { key: "receipt", header: "Receipt", hideOnMobile: true, cell: (r) => (r.receiptUrl ? <a href={r.receiptUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-brand underline"><Paperclip className="h-3.5 w-3.5" aria-hidden />View</a> : <span className="text-warn">Missing</span>), csv: (r) => (r.receiptUrl ? "Yes" : "No") },
    { key: "amount", header: "Amount", className: "text-right", sortValue: (r) => r.amount, cell: (r) => <span className="font-medium">{money(r.amount)}</span>, csv: (r) => r.amount },
    { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusPill status={r.status} />, csv: (r) => r.status },
  ];
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label="Waiting for a decision" value={money(d.summary.pending.amount)} tone="amber" icon={<Clock className="h-5 w-5" />} hint={`${d.summary.pending.count} claim${d.summary.pending.count === 1 ? "" : "s"}`} />
        <Stat label="Approved, not yet paid" value={money(d.summary.approvedUnpaid.amount)} icon={<Wallet className="h-5 w-5" />} hint={`${d.summary.approvedUnpaid.count} to reimburse`} />
        <Stat label="Paid this month" value={money(d.summary.paidThisMonth.amount)} tone="green" icon={<CircleDollarSign className="h-5 w-5" />} hint={`${d.summary.paidThisMonth.count} paid`} />
      </div>
      <DataTable
        rows={d.items} columns={cols} searchText={(r) => `${r.number} ${r.description} ${r.claimantName} ${r.vendorName} ${r.project}`}
        filters={[
          { label: "Status", options: STATUSES.map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() })), test: (r, v) => r.status === v },
          { label: "Category", options: CATEGORIES.map((c) => ({ value: c, label: c })), test: (r, v) => r.category === v },
          { label: "Department", options: d.options.departments.map((x) => ({ value: x.id, label: x.name })), test: (r, v) => r.departmentId === v },
          { label: "Date", options: [{ value: "month", label: "This month" }, { value: "90", label: "Last 90 days" }], test: (r, v) => { const t = new Date(r.expenseDate).getTime(); return v === "month" ? t >= monthStart : t >= Date.now() - 90 * 864e5; } },
        ]}
        toolbar={manage ? <Button size="sm" onClick={() => setForm({ expense: null })}><Plus className="h-4 w-4" aria-hidden />Add expense</Button> : undefined}
        onRowClick={(r) => setSel(r.id)} exportName="expenses"
        empty={{ title: "No expenses yet", text: "Add an employee claim or a company expense, with its receipt.", action: manage ? <Button onClick={() => setForm({ expense: null })}>Add expense</Button> : undefined }}
      />
      {selected && !form && <ExpenseDrawer expense={selected} data={d} onClose={() => setSel(null)} onEdit={() => setForm({ expense: selected })} />}
      {form && <ExpenseForm expense={form.expense} data={d} onClose={() => { setForm(null); setSel(null); }} />}
    </div>
  );
}
