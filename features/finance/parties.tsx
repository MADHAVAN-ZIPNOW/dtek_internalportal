"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Power } from "lucide-react";
import { Badge, Button, Drawer, Field, Input, Modal, Select, Skeleton, Tabs, Textarea } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api, ApiError } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { gstinState, isValidGstin, normGstin, STATES, stateName } from "@/lib/finance/india";
import { FIN, money, StatusPill, TabError, TabLoading, errText, useFinanceRights } from "./shared";

type Kind = "customers" | "vendors";
type Party = {
  id: string; code: string; name: string; legalName?: string; gstin: string; pan: string; addressLine1: string; addressLine2: string; city: string; stateCode: string; pincode: string; country?: string;
  contactName: string; email: string; phone: string; paymentTermsDays: number; tdsApplicable?: boolean; tdsSection?: string; tdsRate?: number; bankAccountNo?: string; bankIfsc?: string; notes: string; active: boolean; outstanding: number;
};
type History = {
  customer?: Party; vendor?: Party; totals: { billed: number; outstanding: number };
  invoices?: { id: string; number: string | null; status: string; overdue: boolean; invoiceDate: string; dueDate: string; currency: string; total: number; amountPaid: number; outstanding: number }[];
  bills?: { id: string; number: string; vendorBillNo: string; status: string; overdue: boolean; billDate: string; dueDate: string; total: number; amountPaid: number; outstanding: number }[];
  payments: { id: string; invoiceNumber?: string | null; billNumber?: string; amount: number; paidOn: string; method: string; reference: string; status: string }[];
};

const BLANK = { name: "", legalName: "", gstin: "", pan: "", addressLine1: "", addressLine2: "", city: "", stateCode: "", pincode: "", country: "India", contactName: "", email: "", phone: "", paymentTermsDays: "15", tdsApplicable: false, tdsSection: "", tdsRate: "0", bankAccountNo: "", bankIfsc: "", notes: "" };

function PartyForm({ kind, party, onClose }: { kind: Kind; party: Party | null; onClose: () => void }) {
  const qc = useQueryClient();
  const vendor = kind === "vendors";
  const [v, setV] = React.useState({
    ...BLANK, paymentTermsDays: vendor ? "30" : "15",
    ...(party ? { ...party, paymentTermsDays: String(party.paymentTermsDays), tdsRate: String(party.tdsRate ?? 0), tdsSection: party.tdsSection ?? "", bankAccountNo: party.bankAccountNo ?? "", bankIfsc: party.bankIfsc ?? "", legalName: party.legalName ?? "", country: party.country ?? "India", tdsApplicable: !!party.tdsApplicable } : {}),
  });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const set = (k: string, val: string | boolean) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };
  const gst = normGstin(v.gstin);
  const gstOk = isValidGstin(gst);
  const m = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { ...v, gstin: gst, paymentTermsDays: Number(v.paymentTermsDays) || 0, tdsRate: Number(v.tdsRate) || 0 };
      if (!vendor) { delete body.tdsSection; delete body.tdsRate; delete body.bankAccountNo; delete body.bankIfsc; } else { delete body.legalName; delete body.country; delete body.tdsApplicable; }
      for (const k of ["id", "code", "outstanding", "createdAt", "updatedAt", "createdById"]) delete body[k];
      return party ? api.patch(`${FIN}/${kind}/${party.id}`, body) : api.post(`${FIN}/${kind}`, body);
    },
    onSuccess: () => { toast.success(party ? "Saved" : vendor ? "Vendor added" : "Customer added"); qc.invalidateQueries({ queryKey: [FIN] }); onClose(); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errText(e)); },
  });
  const submit = () => {
    const er: Record<string, string> = {};
    if (v.name.trim().length < 2) er.name = "Name is required";
    if (gst && !gstOk) er.gstin = "This GSTIN is not valid (15 characters with a correct check digit)";
    if (v.email && !/^\S+@\S+\.\S+$/.test(v.email)) er.email = "Enter a valid e-mail";
    setErrors(er);
    if (!Object.keys(er).length) m.mutate();
  };
  return (
    <Modal open wide onClose={onClose} title={party ? `Edit ${party.name}` : vendor ? "Add vendor" : "Add customer"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>{party ? "Save changes" : vendor ? "Add vendor" : "Add customer"}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Name" required error={errors.name}><Input value={v.name} onChange={(e) => set("name", e.target.value)} autoFocus /></Field></div>
        {!vendor && <div className="sm:col-span-2"><Field label="Legal name" error={errors.legalName} hint="Only if different from the name above. Printed on invoices."><Input value={v.legalName} onChange={(e) => set("legalName", e.target.value)} /></Field></div>}
        <Field label="GSTIN" error={errors.gstin} hint={gst ? (gstOk ? `Valid. State: ${stateName(gstinState(gst))}` : "Not valid yet") : "Leave empty if unregistered. Never guessed."}><Input value={v.gstin} onChange={(e) => { set("gstin", e.target.value.toUpperCase()); const s = gstinState(normGstin(e.target.value)); if (s) set("stateCode", s); }} maxLength={15} className="font-mono" /></Field>
        <Field label="PAN" error={errors.pan}><Input value={v.pan} onChange={(e) => set("pan", e.target.value.toUpperCase())} maxLength={10} className="font-mono" /></Field>
        <div className="sm:col-span-2"><Field label="Address" error={errors.addressLine1}><Input value={v.addressLine1} onChange={(e) => set("addressLine1", e.target.value)} placeholder="Street, area" /></Field></div>
        <div className="sm:col-span-2"><Field label="Address line 2" error={errors.addressLine2}><Input value={v.addressLine2} onChange={(e) => set("addressLine2", e.target.value)} /></Field></div>
        <Field label="City" error={errors.city}><Input value={v.city} onChange={(e) => set("city", e.target.value)} /></Field>
        <Field label="State" error={errors.stateCode} hint="Decides CGST + SGST or IGST"><Select value={v.stateCode} onChange={(e) => set("stateCode", e.target.value)}><option value="">Not set</option>{STATES.map((s) => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</Select></Field>
        <Field label="PIN code" error={errors.pincode}><Input value={v.pincode} onChange={(e) => set("pincode", e.target.value)} inputMode="numeric" /></Field>
        {!vendor && <Field label="Country" error={errors.country}><Input value={v.country} onChange={(e) => set("country", e.target.value)} /></Field>}
        <Field label="Contact person" error={errors.contactName}><Input value={v.contactName} onChange={(e) => set("contactName", e.target.value)} /></Field>
        <Field label="E-mail" error={errors.email}><Input type="email" value={v.email} onChange={(e) => set("email", e.target.value)} /></Field>
        <Field label="Phone" error={errors.phone}><Input value={v.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
        <Field label="Payment terms (days)" error={errors.paymentTermsDays}><Input type="number" min={0} max={365} value={v.paymentTermsDays} onChange={(e) => set("paymentTermsDays", e.target.value)} /></Field>
        {vendor ? (
          <>
            <Field label="TDS section" error={errors.tdsSection} hint="For example 194C, 194J"><Input value={v.tdsSection} onChange={(e) => set("tdsSection", e.target.value)} /></Field>
            <Field label="TDS rate (%)" error={errors.tdsRate}><Input type="number" min={0} max={100} step="0.01" value={v.tdsRate} onChange={(e) => set("tdsRate", e.target.value)} /></Field>
            <Field label="Bank account number" error={errors.bankAccountNo}><Input value={v.bankAccountNo} onChange={(e) => set("bankAccountNo", e.target.value)} /></Field>
            <Field label="IFSC" error={errors.bankIfsc}><Input value={v.bankIfsc} onChange={(e) => set("bankIfsc", e.target.value.toUpperCase())} className="font-mono" maxLength={11} /></Field>
          </>
        ) : (
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={v.tdsApplicable} onChange={(e) => set("tdsApplicable", e.target.checked)} />This customer deducts TDS when paying us</label>
        )}
        <div className="sm:col-span-2"><Field label="Notes" error={errors.notes}><Textarea value={v.notes} onChange={(e) => set("notes", e.target.value)} maxLength={500} className="min-h-[72px]" /></Field></div>
      </div>
    </Modal>
  );
}

function PartyDrawer({ kind, party, onClose, onEdit }: { kind: Kind; party: Party; onClose: () => void; onEdit: () => void }) {
  const qc = useQueryClient();
  const { manage } = useFinanceRights();
  const q = useQuery({ queryKey: [FIN, kind, party.id], queryFn: () => api.get<History>(`${FIN}/${kind}/${party.id}`) });
  const toggle = useMutation({
    mutationFn: () => api.patch(`${FIN}/${kind}/${party.id}`, { active: !party.active }),
    onSuccess: () => { toast.success(party.active ? "Deactivated" : "Reactivated"); qc.invalidateQueries({ queryKey: [FIN] }); onClose(); }, onError: (e) => toast.error(errText(e)),
  });
  const h = q.data;
  const docs = kind === "customers" ? (h?.invoices ?? []).map((i) => ({ id: i.id, no: i.number ?? "Draft", status: i.status, overdue: i.overdue, date: i.invoiceDate, due: i.dueDate, total: i.total, paid: i.amountPaid, out: i.outstanding }))
    : (h?.bills ?? []).map((b) => ({ id: b.id, no: b.number, status: b.status, overdue: b.overdue, date: b.billDate, due: b.dueDate, total: b.total, paid: b.amountPaid, out: b.outstanding }));
  return (
    <Drawer open onClose={onClose} title={party.code}>
      <div className="space-y-6">
        <div>
          <div className="flex flex-wrap items-center gap-2"><h3 className="text-lg font-semibold">{party.name}</h3>{!party.active && <Badge>Inactive</Badge>}</div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-xs text-muted">GSTIN</dt><dd className="font-mono">{party.gstin || "–"}</dd></div><div><dt className="text-xs text-muted">PAN</dt><dd className="font-mono">{party.pan || "–"}</dd></div>
            <div className="col-span-2"><dt className="text-xs text-muted">Address</dt><dd>{[party.addressLine1, party.addressLine2, party.city, party.pincode, stateName(party.stateCode)].filter(Boolean).join(", ") || "–"}</dd></div>
            <div><dt className="text-xs text-muted">Contact</dt><dd>{party.contactName || "–"}</dd></div><div><dt className="text-xs text-muted">Payment terms</dt><dd>{party.paymentTermsDays} days</dd></div>
            <div><dt className="text-xs text-muted">E-mail</dt><dd className="break-all">{party.email || "–"}</dd></div><div><dt className="text-xs text-muted">Phone</dt><dd>{party.phone || "–"}</dd></div>
            {kind === "vendors" && <><div><dt className="text-xs text-muted">TDS</dt><dd>{party.tdsSection ? `${party.tdsSection} at ${party.tdsRate}%` : "None"}</dd></div><div><dt className="text-xs text-muted">Bank</dt><dd>{party.bankAccountNo ? `${party.bankAccountNo} · ${party.bankIfsc}` : "–"}</dd></div></>}
          </dl>
        </div>
        {manage && <div className="flex gap-2"><Button variant="secondary" size="sm" onClick={onEdit}><Pencil className="h-4 w-4" aria-hidden />Edit</Button><Button variant="secondary" size="sm" loading={toggle.isPending} onClick={() => toggle.mutate()}><Power className="h-4 w-4" aria-hidden />{party.active ? "Deactivate" : "Reactivate"}</Button></div>}
        <section>
          <h4 className="mb-1 text-sm font-semibold">History</h4>
          {q.isLoading && <Skeleton className="h-24" />}
          {q.isError && <p className="text-sm text-bad">{errText(q.error)}</p>}
          {h && <p className="mb-3 text-xs text-muted">{kind === "customers" ? "Invoiced" : "Billed"} {money(h.totals.billed)} · Outstanding {money(h.totals.outstanding)}</p>}
          {h && docs.length === 0 && <p className="text-sm text-muted">{kind === "customers" ? "No invoices yet." : "No bills yet."}</p>}
          <ul className="space-y-2">
            {docs.map((d) => (
              <li key={d.id} className="rounded-xl border border-line p-3 text-sm">
                <div className="flex items-center justify-between gap-2"><span className="font-mono text-xs font-medium text-brand">{d.no}</span><span className="flex items-center gap-1.5">{d.overdue && <Badge tone="red">Overdue</Badge>}<StatusPill status={d.status} /></span></div>
                <p className="mt-1 text-xs text-muted">{fmtDate(d.date)} · due {fmtDate(d.due)}</p>
                <p className="mt-1">{money(d.total)} <span className="text-muted">· paid {money(d.paid)} · outstanding {money(d.out)}</span></p>
              </li>
            ))}
          </ul>
        </section>
        {h && h.payments.length > 0 && (
          <section>
            <h4 className="mb-3 text-sm font-semibold">Payments</h4>
            <ul className="space-y-2">
              {h.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between rounded-xl border border-line p-3 text-sm"><div><p className="font-medium">{money(p.amount)} <span className="font-normal text-muted">· {p.invoiceNumber ?? p.billNumber}</span></p><p className="text-xs text-muted">{fmtDate(p.paidOn)}{p.reference && ` · ${p.reference}`}</p></div><StatusPill status={p.status} /></li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Drawer>
  );
}

function PartyList({ kind }: { kind: Kind }) {
  const { manage } = useFinanceRights();
  const q = useQuery({ queryKey: [FIN, kind], queryFn: () => api.get<{ items: Party[] }>(`${FIN}/${kind}`).then((r) => r.items) });
  const [form, setForm] = React.useState<{ party: Party | null } | null>(null);
  const [sel, setSel] = React.useState<string | null>(null);
  if (q.isLoading) return <TabLoading cards={2} />;
  if (q.isError || !q.data) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  const selected = q.data.find((p) => p.id === sel);
  const noun = kind === "customers" ? "customer" : "vendor";
  const cols: Column<Party>[] = [
    { key: "code", header: "Code", sortValue: (r) => r.code, cell: (r) => <span className="font-mono text-xs font-medium text-brand">{r.code}</span>, csv: (r) => r.code },
    { key: "name", header: "Name", sortValue: (r) => r.name, cell: (r) => <div><p className="font-medium text-ink">{r.name}{!r.active && <span className="ml-2 text-xs text-muted">(inactive)</span>}</p><p className="text-xs text-muted">{[r.city, stateName(r.stateCode)].filter(Boolean).join(", ") || "–"}</p></div>, csv: (r) => r.name },
    { key: "gstin", header: "GSTIN", hideOnMobile: true, cell: (r) => <span className="font-mono text-xs">{r.gstin || "–"}</span>, csv: (r) => r.gstin },
    { key: "contact", header: "Contact", hideOnMobile: true, cell: (r) => <div><p>{r.contactName || "–"}</p><p className="text-xs text-muted">{r.email}</p></div>, csv: (r) => r.email },
    { key: "terms", header: "Terms", hideOnMobile: true, sortValue: (r) => r.paymentTermsDays, cell: (r) => `${r.paymentTermsDays} days`, csv: (r) => r.paymentTermsDays },
    { key: "outstanding", header: "Outstanding", className: "text-right", sortValue: (r) => r.outstanding, cell: (r) => <span className={r.outstanding ? "font-medium" : "text-muted"}>{money(r.outstanding)}</span>, csv: (r) => r.outstanding },
  ];
  return (
    <>
      <DataTable
        rows={q.data} columns={cols} searchText={(r) => `${r.code} ${r.name} ${r.gstin} ${r.city} ${r.email} ${r.contactName}`}
        filters={[{ label: "Status", options: [{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }], test: (r, v) => (v === "active" ? r.active : !r.active) }]}
        toolbar={manage ? <Button size="sm" onClick={() => setForm({ party: null })}><Plus className="h-4 w-4" aria-hidden />Add {noun}</Button> : undefined}
        onRowClick={(r) => setSel(r.id)} exportName={kind}
        empty={{ title: `No ${kind} yet`, text: `Add your first ${noun} to start ${kind === "customers" ? "invoicing" : "recording bills"}.`, action: manage ? <Button onClick={() => setForm({ party: null })}>Add {noun}</Button> : undefined }}
      />
      {selected && !form && <PartyDrawer kind={kind} party={selected} onClose={() => setSel(null)} onEdit={() => setForm({ party: selected })} />}
      {form && <PartyForm kind={kind} party={form.party} onClose={() => { setForm(null); setSel(null); }} />}
    </>
  );
}

/** Customers and vendors: contact details, GSTIN / PAN, payment terms, and the history of invoices, bills and payments. */
export function Parties() {
  const [kind, setKind] = React.useState<Kind>("customers");
  return (
    <div className="space-y-5">
      <Tabs tabs={[{ id: "customers" as Kind, label: "Customers" }, { id: "vendors" as Kind, label: "Vendors" }]} value={kind} onChange={setKind} />
      <PartyList key={kind} kind={kind} />
    </div>
  );
}
