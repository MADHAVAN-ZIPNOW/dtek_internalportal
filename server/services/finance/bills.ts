/** Vendor bills and payables: PENDING_APPROVAL -> APPROVED -> PARTIALLY_PAID -> PAID, or VOID. Payments are in payments.ts. Never deleted. */
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, notFound } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { D, r2, type Decimal } from "@/lib/finance/money";
import { billOutstanding, billTax, tdsAmount } from "@/lib/finance/ops";
import { assertChecker, assertOpenPeriod, cleanText, dateInput, finAudit, getCompany, moneyInput, needsChecker, nextNumber, plain, postTax, snap, voidTax } from "./core";

export const billSchema = z.object({
  vendorId: z.string().min(1, "Choose a vendor"),
  vendorBillNo: cleanText(60),
  billDate: dateInput,
  dueDate: dateInput.optional(),
  category: z.string().trim().min(2).max(60).default("General"),
  departmentId: z.string().optional().nullable(),
  project: cleanText(100),
  taxable: moneyInput.refine((v) => v.gt(0), "Amount must be more than zero"),
  /** Used to work out CGST/SGST or IGST when the three amounts below are not given. */
  gstRate: z.coerce.number().min(0).max(40).optional(),
  cgst: moneyInput.optional(), sgst: moneyInput.optional(), igst: moneyInput.optional(),
  itcEligible: z.boolean().default(true),
  tdsSection: cleanText(10),
  tdsAmount: moneyInput.optional(),
  attachmentUrl: z.string().trim().max(300).default(""),
  notes: cleanText(500),
});
type BillInput = z.infer<typeof billSchema>;
export const approveSchema = z.object({ note: z.string().trim().max(300).default("") });

const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Everything derived from the input: due date, the three GST amounts, total and TDS. All maths in decimal. */
async function figures(i: BillInput) {
  const vendor = await db.vendor.findUnique({ where: { id: i.vendorId } });
  if (!vendor || !vendor.active) throw badRequest("Choose an active vendor.", { vendorId: "Choose an active vendor" });
  const fields: Record<string, string> = {};
  if (i.departmentId && !(await db.department.findUnique({ where: { id: i.departmentId }, select: { id: true } }))) fields.departmentId = "Choose a department.";
  if (i.attachmentUrl && !i.attachmentUrl.startsWith("/api/files/")) fields.attachmentUrl = "Upload the attachment again.";
  const dueDate = i.dueDate ?? new Date(i.billDate.getFullYear(), i.billDate.getMonth(), i.billDate.getDate() + vendor.paymentTermsDays);
  if (dueDate < i.billDate) fields.dueDate = "The due date cannot be before the bill date.";
  if (Object.keys(fields).length) throw badRequest("Please check the highlighted fields.", fields);

  const given = i.cgst !== undefined || i.sgst !== undefined || i.igst !== undefined;
  let cgst = D(i.cgst), sgst = D(i.sgst), igst = D(i.igst);
  if (!given) {
    const company = await getCompany();
    const t = billTax(i.taxable, i.gstRate ?? 0, vendor.stateCode, company.stateCode);
    cgst = D(t.cgst); sgst = D(t.sgst); igst = D(t.igst);
  }
  if (igst.gt(0) && (cgst.gt(0) || sgst.gt(0))) throw badRequest("A bill has either CGST + SGST or IGST, not both.", { igst: "Use CGST + SGST or IGST" });
  const total = r2(D(i.taxable).plus(cgst).plus(sgst).plus(igst));
  const section = i.tdsSection || vendor.tdsSection;
  const tds = i.tdsAmount !== undefined ? D(i.tdsAmount) : section && D(vendor.tdsRate).gt(0) ? D(tdsAmount(i.taxable, vendor.tdsRate)) : D(0);
  if (tds.gt(total)) throw badRequest("TDS cannot be more than the bill total.", { tdsAmount: "Too high" });
  return { vendor, dueDate, cgst: r2(cgst), sgst: r2(sgst), igst: r2(igst), total, tds: r2(tds), section: tds.gt(0) ? section : "" };
}

export async function listBills() {
  const [rows, depts, vendors, accounts, company, paidNow] = await Promise.all([
    db.bill.findMany({ orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }], include: { vendor: { select: { id: true, name: true, code: true } } }, take: 2000 }),
    db.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.vendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true, stateCode: true, paymentTermsDays: true, tdsSection: true, tdsRate: true } }),
    db.bankAccount.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, kind: true } }),
    getCompany(),
    db.payment.aggregate({ where: { direction: "OUT", status: "POSTED", billId: { not: null }, paidOn: { gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1) } }, _sum: { amount: true } }),
  ]);
  const today = day(new Date()), week = new Date(today.getTime() + 7 * 864e5);
  const dn = new Map(depts.map((d) => [d.id, d.name]));
  const items = rows.map((b) => {
    const live = ["APPROVED", "PARTIALLY_PAID"].includes(b.status);
    const outstanding = live ? D(billOutstanding(b.total, b.tdsAmount, b.amountPaid)) : D(0);
    return { ...b, vendorName: b.vendor.name, department: b.departmentId ? dn.get(b.departmentId) ?? "" : "", outstanding: outstanding.toNumber(), overdue: outstanding.gt(0) && b.dueDate < today, dueSoon: outstanding.gt(0) && b.dueDate >= today && b.dueDate <= week };
  });
  const tot = (f: (b: (typeof items)[number]) => boolean) => r2(items.filter(f).reduce((a, b) => a.plus(D(b.outstanding)), D(0))).toNumber();
  return {
    items: plain(items),
    summary: { payablesDue: tot((b) => b.outstanding > 0), dueThisWeek: tot((b) => b.dueSoon), overdue: tot((b) => b.overdue), paidThisMonth: r2(paidNow._sum.amount ?? 0).toNumber() },
    options: { departments: depts, vendors: plain(vendors), accounts, companyState: company.stateCode, approvalLimit: company.approvalLimit.toNumber() },
  };
}

export async function createBill(user: SessionUser, i: BillInput) {
  const f = await figures(i);
  return db.$transaction(async (tx) => {
    await assertOpenPeriod(i.billDate, tx);
    const { number } = await nextNumber(tx, "BILL", i.billDate, "BILL", 5);
    const row = await tx.bill.create({
      data: {
        number, vendorId: f.vendor.id, vendorBillNo: i.vendorBillNo, billDate: i.billDate, dueDate: f.dueDate, category: i.category, departmentId: i.departmentId || null, project: i.project,
        taxable: i.taxable.toFixed(2), cgst: f.cgst.toFixed(2), sgst: f.sgst.toFixed(2), igst: f.igst.toFixed(2), total: f.total.toFixed(2), itcEligible: i.itcEligible,
        tdsSection: f.section, tdsAmount: f.tds.toFixed(2), attachmentUrl: i.attachmentUrl, notes: i.notes, status: "PENDING_APPROVAL", createdById: user.uid,
      },
    });
    await finAudit(tx, user, "bill.create", "Bill", row.id, `${number} ${f.vendor.name} ${row.total}`, { after: snap(row) });
    return plain(row);
  });
}

export async function updateBill(user: SessionUser, id: string, i: BillInput) {
  const f = await figures(i);
  return db.$transaction(async (tx) => {
    const before = await tx.bill.findUnique({ where: { id } });
    if (!before) throw notFound("Bill not found.");
    if (before.status !== "PENDING_APPROVAL") throw badRequest("Only a bill that is still waiting for approval can be edited.");
    await assertOpenPeriod(before.billDate, tx);
    await assertOpenPeriod(i.billDate, tx);
    const row = await tx.bill.update({
      where: { id },
      data: {
        vendorId: f.vendor.id, vendorBillNo: i.vendorBillNo, billDate: i.billDate, dueDate: f.dueDate, category: i.category, departmentId: i.departmentId || null, project: i.project,
        taxable: i.taxable.toFixed(2), cgst: f.cgst.toFixed(2), sgst: f.sgst.toFixed(2), igst: f.igst.toFixed(2), total: f.total.toFixed(2), itcEligible: i.itcEligible,
        tdsSection: f.section, tdsAmount: f.tds.toFixed(2), attachmentUrl: i.attachmentUrl, notes: i.notes,
      },
    });
    await finAudit(tx, user, "bill.update", "Bill", id, row.number, { before: snap(before), after: snap(row) });
    return plain(row);
  });
}

export async function approveBill(user: SessionUser, id: string, note: string) {
  return db.$transaction(async (tx) => {
    const b = await tx.bill.findUnique({ where: { id }, include: { vendor: true } });
    if (!b) throw notFound("Bill not found.");
    if (b.status !== "PENDING_APPROVAL") throw badRequest("This bill is not waiting for approval.");
    await assertOpenPeriod(b.billDate, tx);
    if (await needsChecker(b.total, tx)) assertChecker(user, b.createdById);   // above the limit: a different person from whoever entered it
    const row = await tx.bill.update({ where: { id }, data: { status: "APPROVED", approverId: user.uid, approvedAt: new Date() } });
    const common = { entryDate: b.billDate, refType: "BILL", refId: b.id, partyName: b.vendor.name, partyGstin: b.vendor.gstin };
    if (b.itcEligible) {
      // Ledger convention: `taxable` is recorded ONCE per document (on the CGST row, or on the IGST row for inter-state), and the SGST row carries 0.
      const taxable = D(b.taxable);
      const pct = (amt: Decimal.Value) => (taxable.isZero() ? D(0) : r2(D(amt).div(taxable).times(100)));
      await postTax(tx, [
        { ...common, kind: "INPUT", head: "CGST", amount: b.cgst, taxable, rate: pct(b.cgst) },
        { ...common, kind: "INPUT", head: "SGST", amount: b.sgst, taxable: 0, rate: pct(b.sgst) },
        { ...common, kind: "INPUT", head: "IGST", amount: b.igst, taxable, rate: pct(b.igst) },
      ]);
    }
    await postTax(tx, [{ ...common, kind: "TDS_DEDUCTED", head: "TDS", amount: b.tdsAmount, taxable: b.taxable, rate: b.vendor.tdsRate, section: b.tdsSection }]);
    await finAudit(tx, user, "bill.approve", "Bill", id, `${b.number} ${note}`.trim(), { before: snap(b), after: snap(row) });
    return plain(row);
  });
}

export async function voidBill(user: SessionUser, id: string, reason: string) {
  return db.$transaction(async (tx) => {
    const b = await tx.bill.findUnique({ where: { id } });
    if (!b) throw notFound("Bill not found.");
    if (b.status === "VOID") throw badRequest("This bill is already void.");
    if (D(b.amountPaid).gt(0)) throw badRequest("Void the payments on this bill first.");
    if (await tx.payment.count({ where: { billId: id, status: "PENDING_APPROVAL" } })) throw badRequest("Reject the payment waiting for approval first.");
    await assertOpenPeriod(b.billDate, tx);
    const row = await tx.bill.update({ where: { id }, data: { status: "VOID", voidedAt: new Date(), voidReason: reason } });
    await voidTax(tx, "BILL", id);
    await finAudit(tx, user, "bill.void", "Bill", id, `${b.number}: ${reason}`, { before: snap(b), after: snap(row), reason });
    return plain(row);
  });
}

export async function billDetail(id: string) {
  const b = await db.bill.findUnique({ where: { id }, include: { vendor: true, payments: { orderBy: { paidOn: "desc" } } } });
  if (!b) throw notFound("Bill not found.");
  return plain(b);
}
