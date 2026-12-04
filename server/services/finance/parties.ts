/** Customers and vendors. No deletes: a party is deactivated. GSTIN is checksum-validated and never auto-filled. */
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, notFound } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { D, r2 } from "@/lib/finance/money";
import { gstinPan, gstinState, isValidGstin, isValidIfsc, isValidPan, normGstin, normPan } from "@/lib/finance/india";
import { cleanText, finAudit, nextCode, plain, snap } from "./core";

const emailOk = z.union([z.literal(""), z.string().trim().email("Enter a valid e-mail")]).default("");
const base = {
  name: z.string().trim().min(2, "Name is required").max(150),
  gstin: cleanText(20), pan: cleanText(12),
  addressLine1: cleanText(200), addressLine2: cleanText(200), city: cleanText(80), stateCode: cleanText(2), pincode: cleanText(10),
  contactName: cleanText(100), email: emailOk, phone: cleanText(30), notes: cleanText(500),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).default(15),
  active: z.boolean().default(true),
};
export const customerSchema = z.object({ ...base, legalName: cleanText(150), country: cleanText(60).transform((v) => v || "India"), tdsApplicable: z.boolean().default(false) });
export const vendorSchema = z.object({
  ...base, paymentTermsDays: z.coerce.number().int().min(0).max(365).default(30),
  tdsSection: cleanText(10), tdsRate: z.coerce.number().min(0).max(100).default(0), bankAccountNo: cleanText(30), bankIfsc: cleanText(15),
});

/** Checks GSTIN / PAN / IFSC, and sets the state from a valid GSTIN. Throws one field-level error per problem. */
function clean<T extends { gstin: string; pan: string; stateCode: string; bankIfsc?: string }>(d: T): T {
  const fields: Record<string, string> = {};
  const gstin = normGstin(d.gstin), pan = normPan(d.pan);
  if (gstin && !isValidGstin(gstin)) fields.gstin = "This GSTIN is not valid (15 characters with a correct check digit).";
  if (pan && !isValidPan(pan)) fields.pan = "PAN must look like ABCDE1234F.";
  if (gstin && pan && !fields.gstin && !fields.pan && gstinPan(gstin) !== pan) fields.pan = "PAN does not match the PAN inside the GSTIN.";
  if (d.bankIfsc && !isValidIfsc(d.bankIfsc)) fields.bankIfsc = "IFSC must look like HDFC0001234.";
  if (Object.keys(fields).length) throw badRequest("Please check the highlighted fields.", fields);
  return { ...d, gstin, pan, stateCode: gstin ? gstinState(gstin) : d.stateCode, ...(d.bankIfsc ? { bankIfsc: d.bankIfsc.toUpperCase() } : {}) };
}

/* ------------------------------------------------------------------ customers */

export async function listCustomers() {
  const [rows, open] = await Promise.all([
    db.customer.findMany({ orderBy: { name: "asc" } }),
    db.invoice.findMany({ where: { status: { in: ["SENT", "VIEWED", "PARTIALLY_PAID"] } }, select: { customerId: true, totalInr: true, amountPaid: true, exchangeRate: true } }),
  ]);
  const out = new Map<string, ReturnType<typeof D>>();
  for (const i of open) if (i.customerId) out.set(i.customerId, (out.get(i.customerId) ?? D(0)).plus(D(i.totalInr).minus(D(i.amountPaid).times(D(i.exchangeRate)))));
  return rows.map((c) => ({ ...plain(c), outstanding: r2(out.get(c.id) ?? 0).toNumber() }));
}

export async function createCustomer(user: SessionUser, input: z.infer<typeof customerSchema>) {
  const d = clean(input);
  return db.$transaction(async (tx) => {
    const code = await nextCode(tx, "CUSTOMER", "CUST");
    const row = await tx.customer.create({ data: { ...d, code, createdById: user.uid } });
    await finAudit(tx, user, "customer.create", "Customer", row.id, `${code} ${row.name}`, { after: snap(row) });
    return plain(row);
  });
}

/** `raw` is the partial JSON from the browser: it is merged over the stored row and validated as a whole (so defaults can never overwrite a stored value). */
export async function updateCustomer(user: SessionUser, id: string, raw: Record<string, unknown>) {
  const before = await db.customer.findUnique({ where: { id } });
  if (!before) throw notFound("Customer not found.");
  const merged = clean(customerSchema.parse({ ...before, ...raw }));
  return db.$transaction(async (tx) => {
    const row = await tx.customer.update({ where: { id }, data: merged });
    const act = before.active !== row.active ? (row.active ? "customer.reactivate" : "customer.deactivate") : "customer.update";
    await finAudit(tx, user, act, "Customer", id, `${row.code} ${row.name}`, { before: snap(before), after: snap(row) });
    return plain(row);
  });
}

export async function customerHistory(id: string) {
  const c = await db.customer.findUnique({ where: { id }, include: { invoices: { orderBy: { invoiceDate: "desc" }, include: { payments: { where: { status: { not: "VOID" } }, orderBy: { paidOn: "desc" } } } } } });
  if (!c) throw notFound("Customer not found.");
  const now = Date.now();
  const invoices = c.invoices.map((i) => {
    const out = ["SENT", "VIEWED", "PARTIALLY_PAID"].includes(i.status) ? r2(D(i.total).minus(D(i.amountPaid))) : D(0);
    return { id: i.id, number: i.number, status: i.status, overdue: out.gt(0) && i.dueDate.getTime() < now, invoiceDate: i.invoiceDate, dueDate: i.dueDate, currency: i.currency, total: i.total, amountPaid: i.amountPaid, outstanding: out.toNumber() };
  });
  const payments = c.invoices.flatMap((i) => i.payments.map((p) => ({ id: p.id, invoiceNumber: i.number, amount: p.amount, paidOn: p.paidOn, method: p.method, reference: p.reference, status: p.status })));
  const billed = c.invoices.filter((i) => i.status !== "DRAFT" && i.status !== "CANCELLED").reduce((a, i) => a.plus(D(i.totalInr)), D(0));
  return plain({ customer: { ...c, invoices: undefined }, invoices, payments, totals: { billed: r2(billed).toNumber(), outstanding: invoices.reduce((a, i) => a + i.outstanding, 0) } });
}

/* ------------------------------------------------------------------ vendors */

export async function listVendors() {
  const [rows, open] = await Promise.all([
    db.vendor.findMany({ orderBy: { name: "asc" } }),
    db.bill.findMany({ where: { status: { in: ["APPROVED", "PARTIALLY_PAID"] } }, select: { vendorId: true, total: true, tdsAmount: true, amountPaid: true } }),
  ]);
  const owed = new Map<string, ReturnType<typeof D>>();
  for (const b of open) owed.set(b.vendorId, (owed.get(b.vendorId) ?? D(0)).plus(D(b.total).minus(D(b.tdsAmount)).minus(D(b.amountPaid))));
  return rows.map((v) => ({ ...plain(v), outstanding: r2(owed.get(v.id) ?? 0).toNumber() }));
}

export async function createVendor(user: SessionUser, input: z.infer<typeof vendorSchema>) {
  const d = clean(input);
  return db.$transaction(async (tx) => {
    const code = await nextCode(tx, "VENDOR", "VEND");
    const row = await tx.vendor.create({ data: { ...d, tdsRate: r2(d.tdsRate).toFixed(2), code, createdById: user.uid } });
    await finAudit(tx, user, "vendor.create", "Vendor", row.id, `${code} ${row.name}`, { after: snap(row) });
    return plain(row);
  });
}

export async function updateVendor(user: SessionUser, id: string, raw: Record<string, unknown>) {
  const before = await db.vendor.findUnique({ where: { id } });
  if (!before) throw notFound("Vendor not found.");
  const merged = clean(vendorSchema.parse({ ...before, tdsRate: Number(before.tdsRate), ...raw }));
  return db.$transaction(async (tx) => {
    const row = await tx.vendor.update({ where: { id }, data: { ...merged, tdsRate: r2(merged.tdsRate).toFixed(2) } });
    const act = before.active !== row.active ? (row.active ? "vendor.reactivate" : "vendor.deactivate") : "vendor.update";
    await finAudit(tx, user, act, "Vendor", id, `${row.code} ${row.name}`, { before: snap(before), after: snap(row) });
    return plain(row);
  });
}

export async function vendorHistory(id: string) {
  const v = await db.vendor.findUnique({ where: { id }, include: { bills: { orderBy: { billDate: "desc" }, include: { payments: { orderBy: { paidOn: "desc" } } } } } });
  if (!v) throw notFound("Vendor not found.");
  const now = Date.now();
  const bills = v.bills.map((b) => {
    const open = ["APPROVED", "PARTIALLY_PAID"].includes(b.status) ? r2(D(b.total).minus(D(b.tdsAmount)).minus(D(b.amountPaid))) : D(0);
    return { id: b.id, number: b.number, vendorBillNo: b.vendorBillNo, status: b.status, billDate: b.billDate, dueDate: b.dueDate, total: b.total, amountPaid: b.amountPaid, outstanding: open.toNumber(), overdue: open.gt(0) && b.dueDate.getTime() < now };
  });
  const payments = v.bills.flatMap((b) => b.payments.map((p) => ({ id: p.id, billNumber: b.number, amount: p.amount, paidOn: p.paidOn, method: p.method, reference: p.reference, status: p.status })));
  return plain({ vendor: { ...v, bills: undefined }, bills, payments, totals: { billed: r2(v.bills.filter((b) => b.status !== "VOID").reduce((a, b) => a.plus(D(b.total)), D(0))).toNumber(), outstanding: bills.reduce((a, b) => a + b.outstanding, 0) } });
}
