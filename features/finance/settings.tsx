"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ImageUp, Lock, Save } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { api, ApiError, uploadFile } from "@/lib/client";
import { STATES } from "@/lib/finance/india";
import { TEMPLATES } from "@/lib/finance/invoice-schema";
import { FIN, TabError, TabLoading, errText, useFinanceRights } from "./shared";

type Company = Record<string, string | number | boolean>;

/** Company profile (printed on every invoice), numbering, approval limit and period close. */
export function FinanceSettings() {
  const qc = useQueryClient();
  const { manage, approve, isSuper } = useFinanceRights();
  const q = useQuery({ queryKey: [FIN, "company"], queryFn: () => api.get<{ item: Company }>(`${FIN}/company`).then((r) => r.item) });
  const [v, setV] = React.useState<Company | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  React.useEffect(() => { if (q.data && !v) setV(q.data); }, [q.data, v]);
  const save = useMutation({
    mutationFn: () => api.put<{ item: Company }>(`${FIN}/company`, { ...v, paymentTermsDays: Number(v!.paymentTermsDays), approvalLimit: String(v!.approvalLimit) }),
    onSuccess: (r) => { toast.success("Settings saved"); setV(r.item); setErrors({}); qc.invalidateQueries({ queryKey: [FIN] }); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errText(e)); },
  });
  if (q.isError) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  if (!v) return <TabLoading cards={2} />;
  const s = (k: string) => String(v[k] ?? "");
  const set = (k: string, val: string | number | boolean) => { setV((x) => ({ ...x!, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };
  const text = (k: string, label: string, extra?: { hint?: string; mono?: boolean; maxLength?: number }) => (
    <Field label={label} error={errors[k]} hint={extra?.hint}><Input value={s(k)} onChange={(e) => set(k, e.target.value)} disabled={!manage} maxLength={extra?.maxLength} className={extra?.mono ? "font-mono" : ""} /></Field>
  );
  const upload = async (k: string, f?: File | null) => {
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return toast.error("Use a PNG, JPG or WEBP image.");
    try { const r = await uploadFile(f); set(k, r.url); toast.success("Uploaded. Remember to save."); } catch (e) { toast.error(errText(e)); }
  };
  const img = (k: string, label: string) => (
    <Field label={label} hint="PNG, JPG or WEBP, up to 2 MB. Shown on the invoice." error={errors[k]}>
      <div className="flex items-center gap-3">
        {s(k) ? <img src={s(k)} alt={label} className="h-12 max-w-[140px] rounded border border-line bg-white object-contain p-1" /> : <span className="flex h-12 w-24 items-center justify-center rounded border border-dashed border-line text-xs text-muted">None</span>}
        {manage && <label className="cursor-pointer"><span className="inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium hover:bg-surface2"><ImageUp className="h-4 w-4" aria-hidden />Upload</span><input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => upload(k, e.target.files?.[0])} /></label>}
        {manage && s(k) && <Button size="sm" variant="ghost" onClick={() => set(k, "")}>Remove</Button>}
      </div>
    </Field>
  );
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Company on invoices" subtitle="Printed at the top of every invoice. The AI never writes these; they always come from here." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          {text("legalName", "Legal name")}{text("tradeName", "Trade name (optional)")}
          {img("logoUrl", "Logo")}{img("signatureUrl", "Signature or seal")}
          <Field label="Accent colour" hint="Take it from your logo. Used for the title, total and Pay button only." error={errors.accentColor}>
            <div className="flex items-center gap-2"><input type="color" aria-label="Accent colour" disabled={!manage} value={s("accentColor") || "#4f46e5"} onChange={(e) => set("accentColor", e.target.value)} className="h-10 w-14 cursor-pointer rounded-lg border border-line bg-surface p-1" /><Input value={s("accentColor")} onChange={(e) => set("accentColor", e.target.value)} disabled={!manage} className="font-mono" maxLength={7} /></div>
          </Field>
          {text("signatory", "Authorised signatory")}
          <div className="sm:col-span-2">{text("addressLine1", "Address line 1")}</div>
          <div className="sm:col-span-2">{text("addressLine2", "Address line 2")}</div>
          {text("city", "City")}{text("pincode", "Pincode")}
          <Field label="State" error={errors.stateCode} hint="Decides CGST + SGST (same state) or IGST."><Select value={s("stateCode")} onChange={(e) => set("stateCode", e.target.value)} disabled={!manage}><option value="">Choose state</option>{STATES.map((x) => <option key={x.code} value={x.code}>{x.code} {x.name}</option>)}</Select></Field>
          {text("gstin", "GSTIN", { mono: true, maxLength: 15 })}{text("pan", "PAN", { mono: true, maxLength: 10 })}
          {text("email", "E-mail")}{text("phone", "Phone")}{text("website", "Website")}
        </div>
      </Card>

      <Card>
        <CardHeader title="Bank and UPI" subtitle="Printed in the invoice footer. The UPI id also makes the QR code and the Pay button." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          {text("bankName", "Bank")}{text("bankAccountName", "Account name")}{text("bankAccountNo", "Account number", { mono: true })}{text("bankIfsc", "IFSC", { mono: true, maxLength: 11 })}{text("bankBranch", "Branch")}{text("upiId", "UPI id", { hint: "For example name@bank" })}
        </div>
      </Card>

      <Card>
        <CardHeader title="Invoice defaults" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Number prefix" error={errors.invoicePrefix} hint="Numbers look like PREFIX/2026-27/0001. They run in order and are never reused."><Input value={s("invoicePrefix")} onChange={(e) => set("invoicePrefix", e.target.value)} disabled={!manage} maxLength={10} className="font-mono uppercase" /></Field>
          <Field label="Default payment terms (days)"><Input type="number" min={0} max={365} value={s("paymentTermsDays")} onChange={(e) => set("paymentTermsDays", e.target.value)} disabled={!manage} /></Field>
          <Field label="Default template"><Select value={s("defaultTemplate")} onChange={(e) => set("defaultTemplate", e.target.value)} disabled={!manage}>{TEMPLATES.map((t) => <option key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}</option>)}</Select></Field>
          <div className="sm:col-span-2"><Field label="Default terms & conditions"><Textarea rows={3} value={s("defaultTerms")} onChange={(e) => set("defaultTerms", e.target.value)} disabled={!manage} /></Field></div>
          <div className="sm:col-span-2"><Field label="Default notes"><Textarea rows={2} value={s("defaultNotes")} onChange={(e) => set("defaultNotes", e.target.value)} disabled={!manage} /></Field></div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Controls" subtitle="Maker-checker and period close. Every change is on the audit trail." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Approval limit (INR)" error={errors.approvalLimit} hint="Payments, bills and claims above this need a second person to approve (never the person who created them). 0 means every one does."><Input type="number" min={0} value={s("approvalLimit")} onChange={(e) => set("approvalLimit", e.target.value)} disabled={!approve} /></Field>
          <Field label="Books closed up to" error={errors.lockedUntil} hint={isSuper ? "Nothing dated on or before this day can be created, edited or voided. Clear it to reopen." : "Only a Super Admin can close or reopen a period."}>
            <div className="flex items-center gap-2"><Lock className="h-4 w-4 text-muted" aria-hidden /><Input type="date" value={s("lockedUntil")} onChange={(e) => set("lockedUntil", e.target.value)} disabled={!isSuper} /></div>
          </Field>
        </div>
      </Card>

      {manage && <div className="flex justify-end"><Button loading={save.isPending} onClick={() => save.mutate()}><Save className="h-4 w-4" aria-hidden />Save settings</Button></div>}
    </div>
  );
}
