/**
 * Sales invoices: draft, issue (number + tax ledger), cancel, send, remind, render and PDF.
 * All money is computed here, in code, by lib/finance/gst.ts (decimal-safe). Nothing is ever hard-deleted: a mistaken invoice is cancelled and keeps its number.
 */
import { randomBytes } from "node:crypto";
import { addDays, format, startOfDay } from "date-fns";
import type { CompanyProfile, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { badRequest, notFound, HttpError } from "@/lib/api";
import { sendMail } from "@/lib/mail";
import type { SessionUser } from "@/lib/session";
import { D, Decimal, fixed, num as n2 } from "@/lib/finance/money";
import { checkTotals, computeInvoice, selfCheck, toInr, type InvoiceTotals, type Mismatch } from "@/lib/finance/gst";
import { GENERATED_NOTE, renderInvoiceHtml, type RenderInput } from "@/lib/finance/invoice-html";
import { emptyItem, emptyParty, invoiceDocSchema, normaliseDoc, sellerSchema, validateForIssue, type InvoiceDoc, type Item, type Party, type Seller, type Template } from "@/lib/finance/invoice-schema";
import { qrSvg, upiLink } from "@/lib/finance/upi";
import { formatMoney } from "@/lib/finance/money";
import { fyOf, gstinState } from "@/lib/finance/india";
import { storage } from "../files";
import { gatewayConfigured } from "../claude-gateway";
import { assertOpenPeriod, finAudit, getCompany, nextCode, nextNumber, plain, postTax, snap, voidTax, type Tx } from "./core";
import { htmlToPdf } from "./pdf";

/* ------------------------------------------------------------------ defaults */

export const companyToSeller = (c: CompanyProfile): Seller => ({
  name: c.legalName, tradeName: c.tradeName, addressLine1: c.addressLine1, addressLine2: c.addressLine2, city: c.city, stateCode: c.stateCode, pincode: c.pincode,
  gstin: c.gstin, pan: c.pan, email: c.email, phone: c.phone, contactName: "", logoUrl: c.logoUrl, signatureUrl: c.signatureUrl,
  bankName: c.bankName, bankAccountName: c.bankAccountName, bankAccountNo: c.bankAccountNo, bankIfsc: c.bankIfsc, bankBranch: c.bankBranch, upiId: c.upiId, website: c.website,
});

/** A blank invoice with the seller, dates, terms, template and accent taken from Company Settings. */
export function defaultDoc(c: CompanyProfile, today = new Date()): InvoiceDoc {
  return {
    seller: companyToSeller(c), billTo: emptyParty(), shipTo: null, customerId: null,
    invoiceDate: format(today, "yyyy-MM-dd"), dueDate: format(addDays(today, c.paymentTermsDays), "yyyy-MM-dd"),
    placeOfSupply: c.stateCode, reverseCharge: false, poReference: "", currency: "INR", exchangeRate: "1", items: [emptyItem()],
    terms: c.defaultTerms, notes: c.defaultNotes, signatory: c.signatory, template: (c.defaultTemplate as Template) || "MINIMAL", accentColor: c.accentColor, irn: "", irnQr: "", poDate: "",
  };
}

/** The tax engine applied to a document. The browser calls the same function for the live preview. */
export function totalsOf(doc: InvoiceDoc): InvoiceTotals {
  return computeInvoice({
    sellerState: doc.seller.stateCode, placeOfSupply: doc.placeOfSupply,
    lines: doc.items.map((it) => ({ description: it.description, hsn: it.hsn, quantity: it.quantity, unit: it.unit, rate: it.rate, discountPct: it.discountPct, discount: it.discount, gstRate: it.gstRate === "" ? 0 : it.gstRate, taxType: it.taxType })),
  });
}

/* ------------------------------------------------------------------ row <-> doc */

type Row = Prisma.InvoiceGetPayload<{ include: { items: true } }>;
const asParty = (v: unknown): Party => ({ ...emptyParty(), ...((v as Partial<Party>) ?? {}) });

export function docFromRow(r: Row): InvoiceDoc {
  const items: Item[] = [...r.items].sort((a, b) => a.position - b.position).map((i) => ({
    description: i.description, hsn: i.hsn, quantity: i.quantity.toString(), unit: i.unit, rate: i.rate.toString(),
    discountPct: D(i.discountPct).isZero() ? "" : i.discountPct.toString(), discount: D(i.discountPct).isZero() && !D(i.discount).isZero() ? i.discount.toString() : "",
    gstRate: i.gstRate.toString(), taxType: i.taxType as Item["taxType"],
  }));
  return {
    seller: sellerSchema.parse(r.seller ?? {}), billTo: asParty(r.billTo), shipTo: r.shipTo ? asParty(r.shipTo) : null, customerId: r.customerId,
    invoiceDate: format(r.invoiceDate, "yyyy-MM-dd"), dueDate: format(r.dueDate, "yyyy-MM-dd"), placeOfSupply: r.placeOfSupply, reverseCharge: r.reverseCharge, poReference: r.poReference,
    currency: r.currency, exchangeRate: r.exchangeRate.toString(), items, terms: r.terms, notes: r.notes, signatory: r.signatory, template: r.template as Template, accentColor: r.accentColor, irn: r.irn, irnQr: r.irnQr, poDate: "",
  };
}

/** Totals of a saved invoice: the stored figures win (an issued invoice never changes), recomputed lines are only used for the layout. */
export function totalsFromRow(r: Row): InvoiceTotals {
  const t = totalsOf(docFromRow(r));
  if (!r.number) return t;
  return { ...t, subtotal: fixed(r.subtotal), discountTotal: fixed(r.discountTotal), taxableValue: fixed(r.taxableValue), cgst: fixed(r.cgst), sgst: fixed(r.sgst), igst: fixed(r.igst), roundOff: fixed(r.roundOff), total: fixed(r.total) };
}

/* ------------------------------------------------------------------ status and listing */

type Statusy = { status: string; dueDate: Date; total: Decimal.Value; amountPaid: Decimal.Value };
/** Overdue is not stored: it is "open and past its due date", worked out each time so it can never be stale. */
export function effectiveStatus(i: Statusy, now = new Date()): string {
  const open = ["SENT", "VIEWED", "PARTIALLY_PAID"].includes(i.status) && D(i.total).minus(D(i.amountPaid)).gt("0.005");
  return open && i.dueDate < startOfDay(now) ? "OVERDUE" : i.status;
}
export const balanceOf = (i: { total: Decimal.Value; amountPaid: Decimal.Value }) => Decimal.max(D(i.total).minus(D(i.amountPaid)), 0);

function summary(r: Row & { _count?: unknown }) {
  const now = new Date();
  const bal = balanceOf(r);
  const eff = effectiveStatus(r, now);
  return {
    id: r.id, number: r.number, status: eff, baseStatus: r.status, customer: asParty(r.billTo).name, customerId: r.customerId, invoiceDate: r.invoiceDate, dueDate: r.dueDate,
    currency: r.currency, total: n2(r.total), totalInr: n2(r.totalInr), amountPaid: n2(r.amountPaid), balance: n2(bal),
    daysOverdue: eff === "OVERDUE" ? Math.floor((now.getTime() - startOfDay(r.dueDate).getTime()) / 864e5) : 0,
    sentTo: r.sentTo, sentAt: r.sentAt, viewedAt: r.viewedAt, aiGenerated: r.aiGenerated, createdAt: r.createdAt,
  };
}

export async function listInvoices() {
  const rows = await db.invoice.findMany({ orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }], take: 2000, include: { items: true } });
  const items = rows.map(summary);
  const counts: Record<string, number> = {};
  for (const i of items) counts[i.status] = (counts[i.status] ?? 0) + 1;
  const open = items.filter((i) => ["SENT", "VIEWED", "PARTIALLY_PAID", "OVERDUE"].includes(i.status));
  const outstanding = open.reduce((a, i) => a.plus(D(i.balance).times(i.currency === "INR" ? 1 : D(rows.find((x) => x.id === i.id)!.exchangeRate))), new Decimal(0));
  return { items: plain(items), counts, outstanding: n2(outstanding), overdue: items.filter((i) => i.status === "OVERDUE").length };
}

export async function getInvoice(id: string) {
  const r = await db.invoice.findUnique({ where: { id }, include: { items: true, payments: { orderBy: { paidOn: "desc" } } } });
  if (!r) throw notFound("Invoice not found.");
  const makers = await db.user.findMany({ where: { id: { in: [...new Set(r.payments.flatMap((p) => [p.makerId, p.checkerId].filter(Boolean) as string[]))] } }, select: { id: true, name: true } });
  const name = (id?: string | null) => makers.find((m) => m.id === id)?.name ?? "";
  return plain({
    ...summary(r), doc: docFromRow(r), totals: totalsFromRow(r), supplyType: r.supplyType, reminderCount: r.reminderCount, lastReminderAt: r.lastReminderAt, voidReason: r.voidReason, voidedAt: r.voidedAt, sourceText: r.sourceText,
    exchangeRate: n2(r.exchangeRate), publicUrl: process.env.APP_URL ? `${process.env.APP_URL.replace(/\/$/, "")}/api/public/invoices/${r.publicToken}` : "",
    payments: r.payments.map((p) => ({ id: p.id, amount: p.amount, tdsAmount: p.tdsAmount, paidOn: p.paidOn, method: p.method, reference: p.reference, status: p.status, maker: name(p.makerId), checker: name(p.checkerId), voidReason: p.voidReason })),
  });
}

/* ------------------------------------------------------------------ save / issue */

export type SaveInput = { id?: string; mode: "draft" | "issue"; doc: unknown; sourceText?: string; aiGenerated?: boolean; saveCustomer?: boolean; clientTotals?: Partial<Record<"subtotal" | "discountTotal" | "taxableValue" | "cgst" | "sgst" | "igst" | "roundOff" | "total", string | number>> };

function invoiceData(doc: InvoiceDoc, totals: InvoiceTotals) {
  const rate = D(doc.exchangeRate).isZero() ? new Decimal(1) : D(doc.exchangeRate);
  return {
    invoiceDate: new Date(`${doc.invoiceDate}T00:00:00`), dueDate: new Date(`${doc.dueDate}T00:00:00`), placeOfSupply: doc.placeOfSupply, reverseCharge: doc.reverseCharge, poReference: doc.poReference,
    currency: doc.currency, exchangeRate: rate.toFixed(6), template: doc.template, accentColor: doc.accentColor,
    seller: doc.seller as unknown as Prisma.InputJsonValue, billTo: doc.billTo as unknown as Prisma.InputJsonValue, shipTo: (doc.shipTo ?? undefined) as unknown as Prisma.InputJsonValue | undefined,
    subtotal: totals.subtotal, discountTotal: totals.discountTotal, taxableValue: totals.taxableValue, cgst: totals.cgst, sgst: totals.sgst, igst: totals.igst, roundOff: totals.roundOff, total: totals.total,
    totalInr: toInr(totals.total, rate), supplyType: totals.supplyType, terms: doc.terms, notes: doc.notes, signatory: doc.signatory, irn: doc.irn, irnQr: doc.irnQr,
  };
}
const itemRows = (invoiceId: string, t: InvoiceTotals) => t.lines.map((l) => ({
  invoiceId, position: l.position, description: l.description, hsn: l.hsn, quantity: l.quantity, unit: l.unit, rate: l.rate, discountPct: l.discountPct, discount: l.discount,
  taxable: l.taxable, gstRate: l.gstRate, taxType: l.taxType, cgst: l.cgst, sgst: l.sgst, igst: l.igst, amount: l.amount,
}));

/** OUTPUT tax rows for the GST ledger: see the convention in the Finance notes (taxable recorded once per group). */
async function postOutputTax(tx: Tx, invoiceId: string, doc: InvoiceDoc, t: InvoiceTotals, date: Date) {
  const intra = t.supplyType === "INTRA";
  const rows: Prisma.TaxLedgerEntryCreateManyInput[] = [];
  for (const h of t.hsnSummary) {
    const base = { kind: "OUTPUT" as const, period: format(date, "yyyy-MM"), entryDate: date, hsn: h.hsn, refType: "INVOICE", refId: invoiceId, partyName: doc.billTo.name, partyGstin: doc.billTo.gstin };
    const special = h.taxType !== "TAXABLE" ? h.taxType : "";
    if (intra) {
      const half = D(h.gstRate).div(2).toFixed(2);
      rows.push({ ...base, head: "CGST", rate: half, taxable: h.taxable, amount: h.cgst, section: special });
      if (!D(h.sgst).isZero() || !D(h.cgst).isZero()) rows.push({ ...base, head: "SGST", rate: half, taxable: "0", amount: h.sgst, section: special });
    } else rows.push({ ...base, head: "IGST", rate: D(h.gstRate).toFixed(2), taxable: h.taxable, amount: h.igst, section: special });
  }
  if (rows.length) await tx.taxLedgerEntry.createMany({ data: rows });
}

function failFields(fields: Record<string, string>): never {
  throw new HttpError(400, "Please fix the highlighted fields before saving.", fields);
}

export async function saveInvoice(user: SessionUser, input: SaveInput) {
  const parsed = invoiceDocSchema.safeParse(input.doc);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[i.path.join(".") || "_"] = i.message;
    failFields(fields);
  }
  const doc = normaliseDoc(parsed.data);
  const issue = input.mode === "issue";
  if (issue) {
    const errs = validateForIssue(doc);
    if (Object.keys(errs).length) failFields(errs);
  } else if (!doc.billTo.name && !doc.items.some((i) => i.description)) throw badRequest("Add a customer or at least one line before saving a draft.");

  const totals = totalsOf(doc);
  const problems: Mismatch[] = [...selfCheck(totals), ...(input.clientTotals ? checkTotals(totals, input.clientTotals) : [])];
  if (problems.length) {
    console.error("[invoice] totals mismatch", problems);
    throw new HttpError(409, `The totals on screen do not match the server's calculation (${problems.map((p) => `${p.field}: expected ${p.expected}, got ${p.got}`).join("; ")}). Reload the page and try again.`);
  }
  const date = new Date(`${doc.invoiceDate}T00:00:00`);
  if (issue) await assertOpenPeriod(date);
  const company = await getCompany();

  const id = await db.$transaction(async (tx) => {
    let existing: Row | null = null;
    if (input.id) {
      existing = await tx.invoice.findUnique({ where: { id: input.id }, include: { items: true } });
      if (!existing) throw notFound("Invoice not found.");
      if (existing.number || existing.status !== "DRAFT") throw badRequest("This invoice has been issued and can no longer be edited. Cancel it and create a new one if it is wrong.");
    }
    // a customer to link: an existing one, or a new one saved from these details
    let customerId = doc.customerId;
    if (!customerId && input.saveCustomer && doc.billTo.name) {
      const days = Math.max(0, Math.round((new Date(doc.dueDate).getTime() - new Date(doc.invoiceDate).getTime()) / 864e5));
      const c = await tx.customer.create({
        data: { code: await nextCode(tx, "CUSTOMER", "CUST"), name: doc.billTo.name, gstin: doc.billTo.gstin, pan: doc.billTo.pan, addressLine1: doc.billTo.addressLine1, addressLine2: doc.billTo.addressLine2, city: doc.billTo.city, stateCode: doc.billTo.stateCode || gstinState(doc.billTo.gstin), pincode: doc.billTo.pincode, contactName: doc.billTo.contactName, email: doc.billTo.email, phone: doc.billTo.phone, paymentTermsDays: days, createdById: user.uid },
      });
      customerId = c.id;
      await finAudit(tx, user, "customer.create", "Customer", c.id, `Created ${c.code} ${c.name} from an invoice`, { after: snap(c) });
    }
    const alloc = issue ? await nextNumber(tx, "INVOICE", date, company.invoicePrefix || "INV", 4) : null;
    const data = { ...invoiceData(doc, totals), customerId, status: issue ? ("SENT" as const) : ("DRAFT" as const), number: alloc?.number ?? null, series: alloc?.series ?? "", sourceText: (input.sourceText ?? "").slice(0, 4000), aiGenerated: !!input.aiGenerated };
    let inv;
    if (existing) {
      await tx.invoiceItem.deleteMany({ where: { invoiceId: existing.id } });   // draft lines only; issued invoices are never edited
      inv = await tx.invoice.update({ where: { id: existing.id }, data });
    } else inv = await tx.invoice.create({ data: { ...data, createdById: user.uid, publicToken: randomBytes(24).toString("base64url") } });
    await tx.invoiceItem.createMany({ data: itemRows(inv.id, totals) });
    if (issue) await postOutputTax(tx, inv.id, doc, totals, date);
    await finAudit(tx, user, issue ? "invoice.issue" : existing ? "invoice.draft.update" : "invoice.draft.create", "Invoice", inv.id,
      issue ? `Issued ${inv.number} to ${doc.billTo.name}: ${formatMoney(totals.total, doc.currency)}` : `Saved draft for ${doc.billTo.name || "(no customer yet)"}`,
      { before: existing ? snap({ total: existing.total, status: existing.status }) : undefined, after: snap({ number: inv.number, total: totals.total, taxable: totals.taxableValue, supplyType: totals.supplyType, customer: doc.billTo.name, aiGenerated: !!input.aiGenerated }) });
    return inv.id;
  }, { timeout: 20_000 });
  return getInvoice(id);
}

/* ------------------------------------------------------------------ cancel */

export async function cancelInvoice(user: SessionUser, id: string, reason: string) {
  if (reason.trim().length < 3) throw badRequest("Give a reason (at least 3 characters).", { reason: "Give a reason" });
  await db.$transaction(async (tx) => {
    const r = await tx.invoice.findUnique({ where: { id }, include: { payments: true } });
    if (!r) throw notFound("Invoice not found.");
    if (r.status === "CANCELLED") throw badRequest("This invoice is already cancelled.");
    if (r.payments.some((p) => p.status === "POSTED" || p.status === "PENDING_APPROVAL")) throw badRequest("This invoice has payments. Void the payments first, then cancel it.");
    if (r.number) await assertOpenPeriod(r.invoiceDate, tx);
    await tx.invoice.update({ where: { id }, data: { status: "CANCELLED", voidedAt: new Date(), voidReason: reason.trim() } });
    await voidTax(tx, "INVOICE", id);
    await finAudit(tx, user, r.number ? "invoice.cancel" : "invoice.discard", "Invoice", id, `${r.number ?? "Draft"} cancelled: ${reason.trim()}`, { before: snap({ status: r.status, total: r.total }), after: { status: "CANCELLED", reason: reason.trim() } });
  });
  return getInvoice(id);
}

/* ------------------------------------------------------------------ render, PDF */

async function embed(url: string): Promise<string> {
  const m = /^\/api\/files\/([0-9a-f-]{36})\//.exec(url ?? "");
  if (!m) return "";
  const f = await storage.get(m[1]!);
  if (!f || !/^image\/(png|jpeg|webp)$/.test(f.meta.type) || f.data.length > 2_000_000) return "";
  return `data:${f.meta.type};base64,${f.data.toString("base64")}`;
}

/** Everything the renderer needs for a saved invoice: images inlined, UPI link and QR generated. */
export async function renderInputFor(r: Row): Promise<RenderInput> {
  const doc = docFromRow(r);
  const totals = totalsFromRow(r);
  const due = balanceOf(r);
  const link = r.number && D(due).gt(0) ? upiLink({ upiId: doc.seller.upiId, payee: doc.seller.name, amount: due.toFixed(2), note: r.number, currency: doc.currency }) : "";
  const [logoSrc, signatureSrc, upiQrSvg] = await Promise.all([embed(doc.seller.logoUrl), embed(doc.seller.signatureUrl), link ? qrSvg(link, doc.accentColor || "#202124") : Promise.resolve("")]);
  return { doc, totals, number: r.number, amountPaid: r.amountPaid.toFixed(2), status: effectiveStatus(r), upiLink: link, upiQrSvg, logoSrc, signatureSrc };
}

export async function invoicePdf(id: string) {
  const r = await db.invoice.findUnique({ where: { id }, include: { items: true } });
  if (!r) throw notFound("Invoice not found.");
  const html = renderInvoiceHtml({ ...(await renderInputFor(r)), theme: "light", webFonts: false });
  const buffer = await htmlToPdf(html, { footerText: GENERATED_NOTE });
  return { buffer, filename: `${(r.number ?? `draft-${r.id.slice(-6)}`).replace(/[^\w.-]+/g, "-")}.pdf`, number: r.number };
}

/** A PDF of an invoice that is not saved yet (the "Download PDF" button before Save): rendered from the form, nothing is stored. */
export async function previewPdf(input: unknown) {
  const parsed = invoiceDocSchema.safeParse(input);
  if (!parsed.success) throw badRequest("The invoice form has errors. Fix them and try again.");
  const doc = normaliseDoc(parsed.data);
  const totals = totalsOf(doc);
  const [logoSrc, signatureSrc] = await Promise.all([embed(doc.seller.logoUrl), embed(doc.seller.signatureUrl)]);
  const html = renderInvoiceHtml({ doc, totals, number: null, logoSrc, signatureSrc, theme: "light" });
  return htmlToPdf(html, { footerText: GENERATED_NOTE });
}

/** The public "view invoice" page a customer opens from the e-mail. Opening it marks a sent invoice as viewed. */
export async function publicInvoice(token: string): Promise<string | null> {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  const r = await db.invoice.findUnique({ where: { publicToken: token }, include: { items: true } });
  if (!r || !r.number) return null;
  if (!r.viewedAt) {
    await db.invoice.update({ where: { id: r.id }, data: { viewedAt: new Date(), ...(r.status === "SENT" ? { status: "VIEWED" as const } : {}) } });
    await db.auditLog.create({ data: { actorId: null, action: "finance.invoice.viewed", entity: "Invoice", entityId: r.id, detail: `${r.number} was opened by the customer` } }).catch(() => undefined);
  }
  return renderInvoiceHtml({ ...(await renderInputFor(r)), theme: "light", webFonts: true, inlineFooter: true });
}

/* ------------------------------------------------------------------ e-mail */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const emailOk = (s: string) => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(s);

async function mailInvoice(user: SessionUser, id: string, opts: { to: string[]; cc?: string[]; message?: string; reminder?: boolean }) {
  const r = await db.invoice.findUnique({ where: { id }, include: { items: true } });
  if (!r) throw notFound("Invoice not found.");
  if (!r.number || r.status === "DRAFT" || r.status === "CANCELLED") throw badRequest("Only an issued invoice can be e-mailed.");
  const bad = [...opts.to, ...(opts.cc ?? [])].find((a) => !emailOk(a));
  if (bad) throw badRequest(`"${bad}" is not a valid e-mail address.`, { to: "Check the e-mail address" });
  if (!opts.to.length) throw badRequest("Enter at least one e-mail address.", { to: "Enter an e-mail address" });
  const doc = docFromRow(r);
  const bal = balanceOf(r);
  if (opts.reminder && bal.lte("0.005")) throw badRequest("Nothing is due on this invoice.");
  const eff = effectiveStatus(r);
  const link = process.env.APP_URL ? `${process.env.APP_URL.replace(/\/$/, "")}/api/public/invoices/${r.publicToken}` : "";
  const pdf = await invoicePdf(id);
  const amount = formatMoney(bal.toFixed(2), r.currency);
  const subject = opts.reminder ? `${eff === "OVERDUE" ? "Overdue" : "Reminder"}: invoice ${r.number} (${amount})` : `Invoice ${r.number} from ${doc.seller.name}`;
  const body = `<p>Dear ${esc(doc.billTo.contactName || doc.billTo.name)},</p>
    <p>${opts.reminder ? `This is a friendly reminder that invoice <b>${esc(r.number)}</b> ${eff === "OVERDUE" ? `was due on ${format(r.dueDate, "dd MMM yyyy")} and is now overdue` : `is due on ${format(r.dueDate, "dd MMM yyyy")}`}.` : `Please find invoice <b>${esc(r.number)}</b> attached.`}</p>
    <table style="border-collapse:collapse;margin:12px 0"><tr><td style="padding:2px 16px 2px 0;color:#5f6368">Amount due</td><td><b>${esc(amount)}</b></td></tr><tr><td style="padding:2px 16px 2px 0;color:#5f6368">Due date</td><td>${format(r.dueDate, "dd MMM yyyy")}</td></tr></table>
    ${opts.message ? `<p>${esc(opts.message).replace(/\n/g, "<br>")}</p>` : ""}
    ${link ? `<p><a href="${esc(link)}" style="display:inline-block;padding:9px 20px;border:1px solid ${esc(doc.accentColor || "#4f46e5")};border-radius:999px;color:${esc(doc.accentColor || "#4f46e5")};text-decoration:none">View invoice</a></p>` : ""}
    ${doc.seller.bankAccountNo ? `<p style="color:#5f6368;font-size:13px">Bank: ${esc(doc.seller.bankName)} · A/c ${esc(doc.seller.bankAccountNo)} · IFSC ${esc(doc.seller.bankIfsc)}${doc.seller.upiId ? ` · UPI ${esc(doc.seller.upiId)}` : ""}</p>` : ""}
    <p>Thank you,<br>${esc(doc.signatory || doc.seller.name)}<br><span style="color:#5f6368">${esc(doc.seller.name)}</span></p>`;
  const sent = await sendMail({ to: opts.to, cc: opts.cc, subject, html: body, external: true, attachments: [{ name: pdf.filename, type: "application/pdf", content: pdf.buffer }] });
  if (!sent) return { sent: false as const, message: "E-mail is not set up on this server, so nothing was sent. The invoice is unchanged. You can download the PDF and send it yourself." };
  await db.$transaction(async (tx) => {
    await tx.invoice.update({ where: { id }, data: opts.reminder ? { lastReminderAt: new Date(), reminderCount: { increment: 1 } } : { sentAt: new Date(), sentTo: opts.to.join(", ") } });
    await finAudit(tx, user, opts.reminder ? "invoice.remind" : "invoice.send", "Invoice", id, `${opts.reminder ? "Reminder" : "Invoice"} ${r.number} e-mailed to ${opts.to.join(", ")}`, { to: opts.to, cc: opts.cc ?? [] });
  });
  return { sent: true as const, message: `E-mailed to ${opts.to.join(", ")}.` };
}

export const sendInvoice = (user: SessionUser, id: string, o: { to: string[]; cc?: string[]; message?: string }) => mailInvoice(user, id, o);
export const remindInvoice = (user: SessionUser, id: string, o: { to: string[]; cc?: string[]; message?: string }) => mailInvoice(user, id, { ...o, reminder: true });

/* ------------------------------------------------------------------ lookups for the generator screen */

export async function invoiceMeta() {
  const [company, customers, accounts] = await Promise.all([
    getCompany(),
    db.customer.findMany({ where: { active: true }, orderBy: { name: "asc" }, take: 1000 }),
    db.bankAccount.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, kind: true } }),
  ]);
  const doc = defaultDoc(company);
  return {
    defaultDoc: doc, aiEnabled: gatewayConfigured() || !!(process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_CODE_OAUTH_TOKEN), fy: fyOf(new Date()), numberPrefix: company.invoicePrefix, accounts,
    customers: customers.map((c) => ({ id: c.id, code: c.code, paymentTermsDays: c.paymentTermsDays, party: { name: c.name, addressLine1: c.addressLine1, addressLine2: c.addressLine2, city: c.city, stateCode: c.stateCode, pincode: c.pincode, gstin: c.gstin, pan: c.pan, email: c.email, phone: c.phone, contactName: c.contactName } satisfies Party })),
  };
}

