"use client";
/**
 * AI invoice generator + editor. The admin types a sentence, the server reads it (AI, then code checks), and this form opens pre-filled with the
 * uncertain / missing fields highlighted. Totals are computed in code by the same engine the server uses; a live preview sits beside the form.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Download, FileText, Mail, Moon, Plus, Save, Sparkles, Sun, Trash2, Wand2 } from "lucide-react";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, Select, Skeleton, Tabs, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/client";
import { cn } from "@/lib/utils";
import { computeInvoice, selfCheck, GST_RATES } from "@/lib/finance/gst";
import { D, formatMoney } from "@/lib/finance/money";
import { STATES, placeLabel, stateCodeOf, gstinState, isValidGstin } from "@/lib/finance/india";
import { renderInvoiceHtml } from "@/lib/finance/invoice-html";
import { upiLink, qrSvg } from "@/lib/finance/upi";
import { emptyItem, emptyParty, TAX_TYPES, TEMPLATES, UNITS, type InvoiceDoc, type Item, type Party } from "@/lib/finance/invoice-schema";
import { FIN, errText } from "./shared";

type Flag = "missing" | "uncertain";
type Meta = {
  defaultDoc: InvoiceDoc; aiEnabled: boolean; fy: string; numberPrefix: string;
  customers: { id: string; code: string; paymentTermsDays: number; party: Party }[];
};
type DraftResult = { doc: InvoiceDoc; flags: Record<string, Flag>; notes: string[]; questions: string[]; customerMatches: { id: string; name: string; gstin: string; city: string }[] };
type Saved = { id: string; number: string | null; status: string };

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD"];
const EXAMPLE = "Invoice Acme Pvt Ltd, Bengaluru, GSTIN 29XXXXX, for 3 months of website maintenance at 25,000 per month and 40 hours of consulting at 2,500 per hour, 18% GST, due in 15 days.";
const TEMPLATE_LABEL = { MINIMAL: "Minimal", CLASSIC: "Classic", COMPACT: "Compact" } as const;

/** Mutable helpers on the nested doc, addressed by dotted path ("billTo.name", "items.0.rate"). */
function setPath<T>(obj: T, path: string, value: unknown): T {
  const keys = path.split(".");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clone: any = Array.isArray(obj) ? [...(obj as any)] : { ...(obj as any) };
  let cur = clone;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i]!;
    cur[k] = Array.isArray(cur[k]) ? [...cur[k]] : { ...(cur[k] ?? {}) };
    cur = cur[k];
  }
  cur[keys[keys.length - 1]!] = value;
  return clone;
}

export function InvoiceEditor({ draftId }: { draftId?: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const meta = useQuery({ queryKey: [FIN, "invoice-meta"], queryFn: () => api.get<Meta>(`${FIN}/invoice-meta`), staleTime: 60_000 });
  const draft = useQuery({ queryKey: [FIN, "invoice", draftId], enabled: !!draftId, queryFn: () => api.get<{ item: { id: string; number: string | null; status: string; doc: InvoiceDoc; sourceText: string; aiGenerated: boolean } }>(`${FIN}/invoices/${draftId}`).then((r) => r.item) });

  const [doc, setDoc] = React.useState<InvoiceDoc | null>(null);
  const [flags, setFlags] = React.useState<Record<string, Flag>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [notes, setNotes] = React.useState<string[]>([]);
  const [questions, setQuestions] = React.useState<string[]>([]);
  const [matches, setMatches] = React.useState<DraftResult["customerMatches"]>([]);
  const [text, setText] = React.useState("");
  const [ai, setAi] = React.useState(false);
  const [id, setId] = React.useState<string | undefined>(draftId);
  const [theme, setTheme] = React.useState<"light" | "dark">("light");
  const [view, setView] = React.useState<"form" | "preview">("form");
  const [saveCustomer, setSaveCustomer] = React.useState(true);
  const [sendOpen, setSendOpen] = React.useState(false);
  const [confirmIssue, setConfirmIssue] = React.useState<null | "save" | "send">(null);
  const [issued, setIssued] = React.useState<Saved | null>(null);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  React.useEffect(() => { if (!doc && meta.data && !draftId) setDoc(meta.data.defaultDoc); }, [meta.data, doc, draftId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  React.useEffect(() => { if (draft.data && !doc) { setDoc(draft.data.doc); setText(draft.data.sourceText); setAi(draft.data.aiGenerated); } }, [draft.data, doc]);

  const set = React.useCallback((path: string, value: unknown) => {
    setDoc((d) => (d ? setPath(d, path, value) : d));
    setFlags((f) => { if (!f[path]) return f; const { [path]: _, ...rest } = f; return rest; });
    setErrors((e) => { if (!e[path]) return e; const { [path]: _, ...rest } = e; return rest; });
  }, []);

  const totals = React.useMemo(() => (doc ? computeInvoice({
    sellerState: doc.seller.stateCode, placeOfSupply: doc.placeOfSupply,
    lines: doc.items.map((it) => ({ description: it.description, hsn: it.hsn, quantity: it.quantity, unit: it.unit, rate: it.rate, discountPct: it.discountPct, discount: it.discount, gstRate: it.gstRate === "" ? 0 : it.gstRate, taxType: it.taxType })),
  }) : null), [doc]);
  const problems = React.useMemo(() => (totals ? selfCheck(totals) : []), [totals]);

  /* ---- AI draft ---- */
  const draftAi = useMutation({
    mutationFn: () => api.post<DraftResult>(`${FIN}/invoices/ai-draft`, { text }),
    onSuccess: (r) => {
      setDoc(r.doc); setFlags(r.flags); setNotes(r.notes); setQuestions(r.questions); setMatches(r.customerMatches); setAi(true); setErrors({});
      const n = Object.values(r.flags).filter((f) => f === "missing").length;
      toast.success(n ? `Draft ready. ${n} field${n > 1 ? "s" : ""} still need your input.` : "Draft ready. Please review it.");
    },
    onError: (e) => toast.error(errText(e)),
  });

  /* ---- save ---- */
  const save = useMutation({
    mutationFn: (mode: "draft" | "issue") => {
      const body = { mode, doc, sourceText: text, aiGenerated: ai, saveCustomer, clientTotals: totals ? { subtotal: totals.subtotal, discountTotal: totals.discountTotal, taxableValue: totals.taxableValue, cgst: totals.cgst, sgst: totals.sgst, igst: totals.igst, roundOff: totals.roundOff, total: totals.total } : undefined };
      return id ? api.put<{ item: Saved }>(`${FIN}/invoices/${id}`, body) : api.post<{ item: Saved }>(`${FIN}/invoices`, body);
    },
    onSuccess: (r, mode) => {
      qc.invalidateQueries({ queryKey: [FIN, "invoices"] });
      setId(r.item.id);
      if (mode === "issue") { toast.success(`Saved as ${r.item.number}`); setIssued(r.item); if (confirmIssue === "send") setSendOpen(true); else router.replace(`/admin/finance/invoices/${r.item.id}`); }
      else { toast.success("Draft saved"); if (!draftId) router.replace(`/admin/finance/invoices/${r.item.id}`); }
      setConfirmIssue(null);
    },
    onError: (e) => {
      setConfirmIssue(null);
      if (e instanceof ApiError && e.fields) { setErrors(e.fields); setView("form"); }
      toast.error(errText(e));
    },
  });

  const pdf = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${FIN}/invoices/pdf-preview`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(doc), credentials: "same-origin" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not make the PDF.");
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a"); a.href = url; a.download = "invoice-draft.pdf"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    },
    onError: (e) => toast.error(errText(e)),
  });

  if (meta.isError || draft.isError) return <Card className="p-6 text-sm text-bad">{errText(meta.error ?? draft.error)} <button className="underline" onClick={() => { meta.refetch(); draft.refetch(); }}>Retry</button></Card>;
  if (!doc || !totals || !meta.data) return <div className="space-y-4"><Skeleton className="h-28 rounded-2xl" /><div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-96 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div></div>;

  const locked = !!issued;
  const missingCount = Object.values(flags).filter((f) => f === "missing").length;
  const pick = (c: Meta["customers"][number]) => {
    setDoc((d) => d && ({ ...d, customerId: c.id, billTo: c.party, placeOfSupply: c.party.stateCode || d.placeOfSupply, dueDate: addDays(d.invoiceDate, c.paymentTermsDays) }));
    setFlags((f) => Object.fromEntries(Object.entries(f).filter(([k]) => !k.startsWith("billTo"))));
    setMatches([]);
  };

  return (
    <div className="space-y-4">
      {/* ---- AI box ---- */}
      <Card>
        <CardHeader title={<span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-brand" aria-hidden />Describe the invoice</span>} subtitle="Write it the way you would say it. The AI only reads your words and fills the form. It never invents a GSTIN, address or amount, and all the arithmetic is done by the app." />
        <div className="space-y-3 p-5">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} rows={3} placeholder={EXAMPLE} aria-label="Describe the invoice in plain language" disabled={!meta.data.aiEnabled} />
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => draftAi.mutate()} loading={draftAi.isPending} disabled={!meta.data.aiEnabled || text.trim().length < 8}><Wand2 className="h-4 w-4" aria-hidden />Draft with AI</Button>
            <Button variant="ghost" size="sm" onClick={() => setText(EXAMPLE)} disabled={!meta.data.aiEnabled}>Use the example</Button>
            {!meta.data.aiEnabled && <span className="text-xs text-warn">AI drafting is not set up on this server (ANTHROPIC_API_KEY). You can fill the form by hand below.</span>}
            <span className="ml-auto text-xs text-muted">{text.length}/4000</span>
          </div>
          {(notes.length > 0 || questions.length > 0 || matches.length > 0) && (
            <div className="space-y-2 rounded-xl border border-line bg-surface2/60 p-3 text-sm" role="status">
              {questions.map((q, i) => <p key={i}><b className="text-brand">Question:</b> {q}</p>)}
              {notes.map((n, i) => <p key={i} className="text-muted"><AlertTriangle className="mr-1 inline h-3.5 w-3.5 text-warn" aria-hidden />{n}</p>)}
              {matches.length > 0 && <p className="flex flex-wrap items-center gap-2">Saved customers that look like this one: {matches.map((m) => { const c = meta.data!.customers.find((x) => x.id === m.id); return c && <Button key={m.id} size="sm" variant="secondary" onClick={() => pick(c)}>{m.name}{m.city ? `, ${m.city}` : ""}</Button>; })}</p>}
            </div>
          )}
        </div>
      </Card>

      {/* ---- action bar ---- */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          {missingCount > 0 && <Badge tone="amber">{missingCount} field{missingCount > 1 ? "s" : ""} need your input</Badge>}
          {Object.values(flags).some((f) => f === "uncertain") && <Badge tone="blue">Some values to double-check</Badge>}
          {problems.length > 0 && <Badge tone="red">Totals check failed</Badge>}
          {Object.keys(errors).length > 0 && <Badge tone="red">{Object.keys(errors).length} problem{Object.keys(errors).length > 1 ? "s" : ""} to fix</Badge>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => save.mutate("draft")} loading={save.isPending && save.variables === "draft"} disabled={locked}><FileText className="h-4 w-4" aria-hidden />Save draft</Button>
          <Button variant="secondary" onClick={() => pdf.mutate()} loading={pdf.isPending}><Download className="h-4 w-4" aria-hidden />Download PDF</Button>
          <Button variant="secondary" onClick={() => setConfirmIssue("send")} disabled={locked}><Mail className="h-4 w-4" aria-hidden />Send by e-mail</Button>
          <Button onClick={() => setConfirmIssue("save")} loading={save.isPending && save.variables === "issue"} disabled={locked}><Save className="h-4 w-4" aria-hidden />Save</Button>
        </div>
      </div>

      <div className="lg:hidden"><Tabs tabs={[{ id: "form", label: "Details" }, { id: "preview", label: "Preview" }]} value={view} onChange={setView} /></div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className={cn("space-y-4 lg:h-[calc(100dvh-22rem)] lg:min-h-[28rem] lg:overflow-y-auto lg:pr-1", view === "preview" && "hidden lg:block")}>
          <FormBody doc={doc} set={set} flags={flags} errors={errors} totals={totals} meta={meta.data} pick={pick} saveCustomer={saveCustomer} setSaveCustomer={setSaveCustomer} setDoc={setDoc} />
        </div>
        <div className={cn("lg:h-[calc(100dvh-22rem)] lg:min-h-[28rem]", view === "form" && "hidden lg:block")}>
          <Preview doc={doc} totals={totals} number={issued?.number ?? null} theme={theme} setTheme={setTheme} />
        </div>
      </div>

      <Modal open={confirmIssue !== null} onClose={() => setConfirmIssue(null)} title="Save this invoice?"
        footer={<><Button variant="secondary" onClick={() => setConfirmIssue(null)}>Not yet</Button><Button loading={save.isPending} onClick={() => save.mutate("issue")}>Save and assign number</Button></>}>
        <p className="text-sm text-muted">Saving assigns the next invoice number in the <b>{meta.data.numberPrefix}/{meta.data.fy}</b> series and records {formatMoney(totals.total, doc.currency)} as sales. The number is never reused, and an issued invoice cannot be edited afterwards (cancel it and create a new one if it is wrong).</p>
      </Modal>
      {issued && <SendModal open={sendOpen} onClose={() => { setSendOpen(false); router.replace(`/admin/finance/invoices/${issued.id}`); }} invoiceId={issued.id} defaultTo={doc.billTo.email} onDone={() => { setSendOpen(false); router.replace(`/admin/finance/invoices/${issued.id}`); }} />}
    </div>
  );
}

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ================================================================== form */

type FormProps = {
  doc: InvoiceDoc; set: (path: string, v: unknown) => void; flags: Record<string, Flag>; errors: Record<string, string>; totals: ReturnType<typeof computeInvoice>;
  meta: Meta; pick: (c: Meta["customers"][number]) => void; saveCustomer: boolean; setSaveCustomer: (b: boolean) => void; setDoc: React.Dispatch<React.SetStateAction<InvoiceDoc | null>>;
};

function FormBody(p: FormProps) {
  const { doc, set, flags, errors, totals } = p;
  /** error / hint / highlight for one field */
  const fp = (path: string, hint?: string) => ({
    error: errors[path],
    hint: errors[path] ? undefined : flags[path] === "missing" ? "Not in your text: please enter it" : flags[path] === "uncertain" ? "Please check this value" : hint,
  });
  const hi = (path: string) => (flags[path] === "missing" ? "!border-amber-500 ring-2 ring-amber-500/30" : flags[path] === "uncertain" ? "!border-sky-500 ring-2 ring-sky-500/30" : errors[path] ? "!border-bad" : "");
  const place = doc.placeOfSupply;
  const intra = totals.supplyType === "INTRA";

  const party = (key: "billTo" | "shipTo", title: string) => {
    const v: Party = (key === "billTo" ? doc.billTo : doc.shipTo) ?? emptyParty();
    const f = (k: keyof Party) => `${key}.${k}`;
    const upd = (k: keyof Party, val: string) => {
      if (key === "shipTo" && !doc.shipTo) p.setDoc((d) => d && ({ ...d, shipTo: { ...emptyParty(), [k]: val } }));
      else set(f(k), val);
    };
    const onGstin = (val: string) => {
      upd("gstin", val.toUpperCase());
      if (isValidGstin(val)) { set(f("stateCode"), gstinState(val)); if (key === "billTo" && !place) set("placeOfSupply", gstinState(val)); }
    };
    return (
      <Card>
        <CardHeader title={title} action={key === "shipTo" && doc.shipTo ? <Button size="sm" variant="ghost" onClick={() => p.setDoc((d) => d && ({ ...d, shipTo: null }))}>Same as bill to</Button> : undefined} />
        {key === "shipTo" && !doc.shipTo ? (
          <div className="p-5"><p className="mb-3 text-sm text-muted">Shipped to the billing address.</p><Button size="sm" variant="secondary" onClick={() => p.setDoc((d) => d && ({ ...d, shipTo: emptyParty() }))}>Add a different ship-to address</Button></div>
        ) : (
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="Name" required {...fp(f("name"))}><Input value={v.name} onChange={(e) => upd("name", e.target.value)} className={hi(f("name"))} /></Field></div>
            <div className="sm:col-span-2"><Field label="Address" {...fp(f("addressLine1"))}><Input value={v.addressLine1} onChange={(e) => upd("addressLine1", e.target.value)} className={hi(f("addressLine1"))} placeholder="Street, area" /></Field></div>
            <Field label="City" {...fp(f("city"))}><Input value={v.city} onChange={(e) => upd("city", e.target.value)} className={hi(f("city"))} /></Field>
            <Field label="Pincode" {...fp(f("pincode"))}><Input value={v.pincode} onChange={(e) => upd("pincode", e.target.value)} inputMode="numeric" maxLength={6} className={hi(f("pincode"))} /></Field>
            <Field label="State" {...fp(f("stateCode"))}>
              <Select value={v.stateCode} onChange={(e) => { upd("stateCode", e.target.value); if (key === "billTo" && !place) set("placeOfSupply", e.target.value); }} className={hi(f("stateCode"))}>
                <option value="">Choose state</option>{STATES.map((s) => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}
              </Select>
            </Field>
            <Field label="GSTIN" {...fp(f("gstin"), "15 characters. Leave empty for an unregistered buyer.")}><Input value={v.gstin} onChange={(e) => onGstin(e.target.value)} maxLength={15} className={cn("font-mono uppercase", hi(f("gstin")))} /></Field>
            {key === "billTo" && <>
              <Field label="PAN" {...fp(f("pan"))}><Input value={v.pan} onChange={(e) => upd("pan", e.target.value.toUpperCase())} maxLength={10} className={cn("font-mono uppercase", hi(f("pan")))} /></Field>
              <Field label="Contact person" {...fp(f("contactName"))}><Input value={v.contactName} onChange={(e) => upd("contactName", e.target.value)} /></Field>
              <Field label="E-mail" {...fp(f("email"))}><Input type="email" value={v.email} onChange={(e) => upd("email", e.target.value)} /></Field>
              <Field label="Phone" {...fp(f("phone"))}><Input value={v.phone} onChange={(e) => upd("phone", e.target.value)} /></Field>
            </>}
          </div>
        )}
      </Card>
    );
  };

  const item = (i: number) => {
    const it = doc.items[i]!;
    const line = totals.lines[i];
    const u = (k: keyof Item, val: string) => set(`items.${i}.${k}`, val);
    const taxable = it.taxType === "TAXABLE";
    return (
      <li key={i} className="rounded-xl border border-line p-3">
        <div className="mb-2 flex items-center justify-between"><span className="text-xs font-medium text-muted">Item {i + 1}</span>
          <Button size="sm" variant="ghost" aria-label={`Remove item ${i + 1}`} disabled={doc.items.length === 1} onClick={() => set("items", doc.items.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" aria-hidden /></Button></div>
        <div className="grid gap-3 sm:grid-cols-6">
          <div className="sm:col-span-6"><Field label="Description" required {...fp(`items.${i}.description`)}><Textarea rows={2} className={cn("min-h-[56px]", hi(`items.${i}.description`))} value={it.description} onChange={(e) => u("description", e.target.value)} /></Field></div>
          <div className="sm:col-span-2"><Field label="HSN / SAC" {...fp(`items.${i}.hsn`)}><Input value={it.hsn} onChange={(e) => u("hsn", e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={8} className={cn("font-mono", hi(`items.${i}.hsn`))} /></Field></div>
          <Field label="Qty" required {...fp(`items.${i}.quantity`)}><Input value={it.quantity} onChange={(e) => u("quantity", e.target.value)} inputMode="decimal" className={hi(`items.${i}.quantity`)} /></Field>
          <Field label="Unit"><Select value={it.unit} onChange={(e) => u("unit", e.target.value)}>{[...new Set([it.unit, ...UNITS])].filter(Boolean).map((x) => <option key={x}>{x}</option>)}</Select></Field>
          <div className="sm:col-span-2"><Field label={`Rate (${doc.currency})`} required {...fp(`items.${i}.rate`)}><Input value={it.rate} onChange={(e) => u("rate", e.target.value)} inputMode="decimal" className={hi(`items.${i}.rate`)} /></Field></div>
          <Field label="Discount %" {...fp(`items.${i}.discountPct`)}><Input value={it.discountPct} onChange={(e) => u("discountPct", e.target.value)} inputMode="decimal" className={hi(`items.${i}.discountPct`)} /></Field>
          <Field label="Tax"><Select value={it.taxType} onChange={(e) => { u("taxType", e.target.value); if (e.target.value !== "TAXABLE") u("gstRate", "0"); }}>{TAX_TYPES.map((t) => <option key={t} value={t}>{t === "TAXABLE" ? "Taxable" : t === "EXEMPT" ? "Exempt" : t === "NIL_RATED" ? "Nil rated" : "Zero rated"}</option>)}</Select></Field>
          <Field label="GST %" required={taxable} {...fp(`items.${i}.gstRate`)}>
            <Input value={taxable ? it.gstRate : "0"} disabled={!taxable} onChange={(e) => u("gstRate", e.target.value)} inputMode="decimal" list="gst-rates" className={hi(`items.${i}.gstRate`)} />
          </Field>
          <div className="flex items-end sm:col-span-2"><p className="w-full pb-2 text-right text-sm">Amount <b className="tabular-nums">{line ? formatMoney(line.amount, doc.currency) : "–"}</b></p></div>
        </div>
      </li>
    );
  };

  return (
    <>
      <datalist id="gst-rates">{GST_RATES.map((r) => <option key={r} value={r} />)}</datalist>
      {p.meta.customers.length > 0 && (
        <Card className="p-4">
          <Field label="Saved customer" hint="Pick one to fill the bill-to details, or type them below.">
            <Select value={doc.customerId ?? ""} onChange={(e) => { const c = p.meta.customers.find((x) => x.id === e.target.value); if (c) p.pick(c); else set("customerId", null); }}>
              <option value="">New customer</option>{p.meta.customers.map((c) => <option key={c.id} value={c.id}>{c.party.name} ({c.code})</option>)}
            </Select>
          </Field>
        </Card>
      )}
      {party("billTo", "Bill to")}
      {party("shipTo", "Ship to")}
      {!doc.customerId && doc.billTo.name && <label className="flex items-center gap-2 px-1 text-sm"><input type="checkbox" checked={p.saveCustomer} onChange={(e) => p.setSaveCustomer(e.target.checked)} className="h-4 w-4 accent-[var(--brand)]" />Save this buyer as a customer when I save the invoice</label>}

      <Card>
        <CardHeader title="Invoice details" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Invoice number" hint="Assigned automatically on Save (never reused)."><Input value="Assigned on save" disabled /></Field>
          <Field label="PO reference" {...fp("poReference")}><Input value={doc.poReference} onChange={(e) => set("poReference", e.target.value)} /></Field>
          <Field label="Invoice date" required {...fp("invoiceDate")}><Input type="date" value={doc.invoiceDate} onChange={(e) => { set("invoiceDate", e.target.value); }} /></Field>
          <Field label="Due date" required {...fp("dueDate")}><Input type="date" value={doc.dueDate} onChange={(e) => set("dueDate", e.target.value)} className={hi("dueDate")} /></Field>
          <Field label="Place of supply" required {...fp("placeOfSupply", `Seller state ${placeLabel(doc.seller.stateCode) || "not set"}. Same state: CGST + SGST, otherwise IGST.`)}>
            <Select value={doc.placeOfSupply} onChange={(e) => set("placeOfSupply", e.target.value)} className={hi("placeOfSupply")}><option value="">Choose</option>{STATES.map((s) => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}</Select>
          </Field>
          <Field label="Reverse charge"><Select value={doc.reverseCharge ? "Y" : "N"} onChange={(e) => set("reverseCharge", e.target.value === "Y")}><option value="N">No</option><option value="Y">Yes</option></Select></Field>
          <Field label="Currency"><Select value={doc.currency} onChange={(e) => { set("currency", e.target.value); if (e.target.value === "INR") set("exchangeRate", "1"); else if (doc.exchangeRate === "1") set("exchangeRate", ""); }}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          {doc.currency !== "INR" && <Field label={`1 ${doc.currency} in INR`} required {...fp("exchangeRate")}><Input value={doc.exchangeRate} onChange={(e) => set("exchangeRate", e.target.value)} inputMode="decimal" className={hi("exchangeRate")} /></Field>}
        </div>
        <p className="px-5 pb-4 text-xs text-muted">Supply: <b>{totals.supplyType === "INTRA" ? "Intra-state (CGST + SGST)" : totals.supplyType === "EXPORT" ? "Export (IGST)" : "Inter-state (IGST)"}</b>{doc.placeOfSupply ? ` · ${placeLabel(doc.placeOfSupply)}` : ""}{stateCodeOf(doc.billTo.stateCode) && doc.placeOfSupply && doc.billTo.stateCode !== doc.placeOfSupply ? " · differs from the buyer's state" : ""}</p>
      </Card>

      <Card>
        <CardHeader title="Line items" action={<Button size="sm" variant="secondary" onClick={() => set("items", [...doc.items, emptyItem()])}><Plus className="h-4 w-4" aria-hidden />Add item</Button>} />
        <div className="p-5">
          {errors.items && <p className="mb-2 text-sm text-bad" role="alert">{errors.items}</p>}
          {flags.items && <p className="mb-2 text-sm text-warn">No line items were found in your text. Add them below.</p>}
          <ul className="space-y-3">{doc.items.map((_, i) => item(i))}</ul>
        </div>
      </Card>

      <Card>
        <CardHeader title="Totals" subtitle="Calculated by the app, in code. The AI never touches these numbers." />
        <div className="space-y-1.5 p-5 text-sm">
          {([["Subtotal", totals.subtotal], ["Discount", `-${totals.discountTotal}`], ["Taxable value", totals.taxableValue]] as const).map(([k, v]) => <Row key={k} k={k} v={formatMoney(v, doc.currency)} />)}
          {intra ? <><Row k="CGST" v={formatMoney(totals.cgst, doc.currency)} /><Row k="SGST" v={formatMoney(totals.sgst, doc.currency)} /></> : <Row k="IGST" v={formatMoney(totals.igst, doc.currency)} />}
          <Row k="Round off" v={formatMoney(totals.roundOff, doc.currency)} />
          <div className="mt-2 flex justify-between border-t border-line pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums text-brand">{formatMoney(totals.total, doc.currency)}</span></div>
          {doc.currency !== "INR" && D(doc.exchangeRate).gt(0) && <Row k={`In INR (@ ${doc.exchangeRate})`} v={formatMoney(D(totals.total).times(doc.exchangeRate).toFixed(2), "INR")} />}
          <p className="pt-1 text-xs text-ok" role="status">{selfCheck(totals).length === 0 ? "Totals re-checked: every line adds up." : "Totals check failed. Do not save; reload the page."}</p>
        </div>
      </Card>

      <Card>
        <CardHeader title="Terms, notes and look" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Terms & conditions"><Textarea rows={3} value={doc.terms} onChange={(e) => set("terms", e.target.value)} /></Field></div>
          <div className="sm:col-span-2"><Field label="Notes"><Textarea rows={2} value={doc.notes} onChange={(e) => set("notes", e.target.value)} /></Field></div>
          <Field label="Authorised signatory"><Input value={doc.signatory} onChange={(e) => set("signatory", e.target.value)} /></Field>
          <Field label="Accent colour" hint="From your logo. Used for the title, total and Pay button only."><div className="flex items-center gap-2"><input type="color" aria-label="Accent colour" value={doc.accentColor || "#4f46e5"} onChange={(e) => set("accentColor", e.target.value)} className="h-10 w-14 cursor-pointer rounded-lg border border-line bg-surface p-1" /><Input value={doc.accentColor} onChange={(e) => set("accentColor", e.target.value)} maxLength={7} className="font-mono" /></div></Field>
          <div className="sm:col-span-2"><Field label="Template"><div className="flex gap-2" role="radiogroup" aria-label="Template">{TEMPLATES.map((t) => <Button key={t} type="button" role="radio" aria-checked={doc.template === t} size="sm" variant={doc.template === t ? "primary" : "secondary"} onClick={() => set("template", t)}>{TEMPLATE_LABEL[t]}</Button>)}</div></Field></div>
        </div>
      </Card>
    </>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between text-muted"><span>{k}</span><span className="tabular-nums text-ink">{v}</span></div>;

/* ================================================================== live preview */

export function Preview({ doc, totals, number, theme, setTheme, amountPaid, status }: { doc: InvoiceDoc; totals: ReturnType<typeof computeInvoice>; number: string | null; theme: "light" | "dark"; setTheme: (t: "light" | "dark") => void; amountPaid?: string; status?: string }) {
  const [qr, setQr] = React.useState({ link: "", svg: "" });
  const frame = React.useRef<HTMLIFrameElement>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const [scale, setScale] = React.useState(0.7);
  const [h, setH] = React.useState(1123);

  // the UPI QR needs the amount, so it is rebuilt (debounced) when the total changes
  React.useEffect(() => {
    const t = setTimeout(async () => {
      const due = D(totals.total).minus(amountPaid ?? 0);
      const link = due.gt(0) ? upiLink({ upiId: doc.seller.upiId, payee: doc.seller.name, amount: due.toFixed(2), note: number ?? "Invoice", currency: doc.currency }) : "";
      setQr({ link, svg: link ? await qrSvg(link, doc.accentColor || "#202124") : "" });
    }, 250);
    return () => clearTimeout(t);
  }, [doc.seller.upiId, doc.seller.name, doc.accentColor, doc.currency, totals.total, number, amountPaid]);

  const html = React.useMemo(() => renderInvoiceHtml({ doc, totals, number, amountPaid, status, upiLink: qr.link, upiQrSvg: qr.svg, logoSrc: doc.seller.logoUrl, signatureSrc: doc.seller.signatureUrl, theme, webFonts: true, inlineFooter: true }), [doc, totals, number, qr, theme, amountPaid, status]);
  const [debounced, setDebounced] = React.useState(html);
  React.useEffect(() => { const t = setTimeout(() => setDebounced(html), 200); return () => clearTimeout(t); }, [html]);

  React.useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, Math.max(0.3, el.clientWidth / 794))));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const fit = () => { const d = frame.current?.contentDocument?.documentElement; if (d) setH(Math.max(1123, d.scrollHeight)); };

  return (
    <Card className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <h3 className="text-sm font-semibold">Live preview</h3>
        <Button size="sm" variant="ghost" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label={`Switch preview to ${theme === "light" ? "dark" : "light"}`}>{theme === "light" ? <Moon className="h-4 w-4" aria-hidden /> : <Sun className="h-4 w-4" aria-hidden />}{theme === "light" ? "Dark" : "Light"} preview</Button>
      </div>
      <div ref={box} className={cn("min-h-0 flex-1 overflow-auto p-3", theme === "dark" ? "bg-neutral-900" : "bg-surface2")}>
        <div style={{ width: 794 * scale, height: h * scale, margin: "0 auto" }} className="overflow-hidden rounded-md shadow-card">
          <iframe ref={frame} title="Invoice preview" sandbox="allow-same-origin" srcDoc={debounced} onLoad={fit} style={{ width: 794, height: h, border: 0, transform: `scale(${scale})`, transformOrigin: "0 0", background: "#fff" }} />
        </div>
      </div>
      <p className="border-t border-line px-4 py-2 text-xs text-muted">The PDF is rendered from this same layout (A4, page numbers and a computer-generated footer are added on every page). The dark preview is for the screen only; the PDF is always light.</p>
    </Card>
  );
}

/* ================================================================== send by e-mail */

export function SendModal({ open, onClose, invoiceId, defaultTo, onDone, reminder }: { open: boolean; onClose: () => void; invoiceId: string; defaultTo: string; onDone: () => void; reminder?: boolean }) {
  const qc = useQueryClient();
  const [to, setTo] = React.useState(defaultTo);
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect
  React.useEffect(() => { if (open) { setTo(defaultTo); setErr(""); } }, [open, defaultTo]);
  const m = useMutation({
    mutationFn: () => api.post<{ sent: boolean; message: string }>(`${FIN}/invoices/${invoiceId}/${reminder ? "remind" : "send"}`, { to: to.split(/[,;\s]+/).filter(Boolean), message: msg || undefined }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: [FIN] }); if (r.sent) { toast.success(r.message); onDone(); } else { toast.warning(r.message, { duration: 9000 }); setErr(r.message); } },
    onError: (e) => { setErr(errText(e)); },
  });
  return (
    <Modal open={open} onClose={onClose} title={reminder ? "Send a payment reminder" : "Send invoice by e-mail"}
      footer={<><Button variant="secondary" onClick={onClose}>{reminder ? "Cancel" : "Skip for now"}</Button><Button loading={m.isPending} onClick={() => m.mutate()}><Mail className="h-4 w-4" aria-hidden />Send</Button></>}>
      <div className="space-y-4">
        <Field label="To" required error={err && !to.trim() ? "Enter an e-mail address" : undefined} hint="Separate several addresses with commas. The PDF is attached and a View invoice link is included."><Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="accounts@customer.com" type="text" inputMode="email" /></Field>
        <Field label="Message (optional)"><Textarea rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={1000} /></Field>
        {err && <p className="text-sm text-bad" role="alert">{err}</p>}
      </div>
    </Modal>
  );
}
