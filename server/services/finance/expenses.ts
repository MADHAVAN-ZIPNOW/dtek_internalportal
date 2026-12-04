/** Expenses and employee reimbursement claims: SUBMITTED -> APPROVED / REJECTED -> PAID (paid through payments.ts). Never deleted, only voided. */
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, notFound } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { D, r2 } from "@/lib/finance/money";
import { assertChecker, assertOpenPeriod, cleanText, dateInput, finAudit, moneyInput, needsChecker, nextNumber, plain, postTax, snap, voidTax, getCompany } from "./core";

export const expenseSchema = z.object({
  claimantId: z.string().optional().nullable(),
  departmentId: z.string().optional().nullable(),
  project: cleanText(100),
  category: z.string().trim().min(2, "Choose a category").max(60),
  vendorName: cleanText(120),
  description: z.string().trim().min(3, "Describe the expense").max(300),
  expenseDate: dateInput,
  amount: moneyInput.refine((v) => v.gt(0), "Amount must be more than zero"),
  gstAmount: moneyInput.optional(),
  receiptUrl: z.string().trim().max(300).default(""),
  receiptName: cleanText(150),
  reimbursable: z.boolean().optional(),
});
type ExpenseInput = z.infer<typeof expenseSchema>;
export const decisionSchema = z.object({ decision: z.enum(["APPROVE", "REJECT"]), note: z.string().trim().max(300).default("") });

async function checked(i: ExpenseInput) {
  const fields: Record<string, string> = {};
  if (D(i.gstAmount).gt(D(i.amount))) fields.gstAmount = "GST cannot be more than the amount.";
  if (i.receiptUrl && !i.receiptUrl.startsWith("/api/files/")) fields.receiptUrl = "Upload the receipt again.";
  if (i.claimantId && !(await db.user.findFirst({ where: { id: i.claimantId, status: "ACTIVE" }, select: { id: true } }))) fields.claimantId = "Choose an active employee.";
  if (i.departmentId && !(await db.department.findUnique({ where: { id: i.departmentId }, select: { id: true } }))) fields.departmentId = "Choose a department.";
  if (Object.keys(fields).length) throw badRequest("Please check the highlighted fields.", fields);
}

const include = { claimant: { select: { id: true, name: true } } } as const;

export async function listExpenses() {
  const [rows, depts] = await Promise.all([
    db.expense.findMany({ orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }], include, take: 2000 }),
    db.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const dn = new Map(depts.map((d) => [d.id, d.name]));
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const sumOf = (f: (r: (typeof rows)[number]) => boolean) => r2(rows.filter(f).reduce((a, r) => a.plus(D(r.amount)), D(0))).toNumber();
  return {
    items: plain(rows.map((r) => ({ ...r, department: r.departmentId ? dn.get(r.departmentId) ?? "" : "", claimantName: r.claimant?.name ?? "" }))),
    summary: {
      pending: { count: rows.filter((r) => r.status === "SUBMITTED").length, amount: sumOf((r) => r.status === "SUBMITTED") },
      approvedUnpaid: { count: rows.filter((r) => r.status === "APPROVED" && r.reimbursable).length, amount: sumOf((r) => r.status === "APPROVED" && r.reimbursable) },
      paidThisMonth: { count: rows.filter((r) => r.status === "PAID" && r.paidOn && r.paidOn >= monthStart).length, amount: sumOf((r) => r.status === "PAID" && !!r.paidOn && r.paidOn >= monthStart) },
    },
    options: { departments: depts, people: await db.user.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }), approvalLimit: (await getCompany()).approvalLimit.toNumber() },
  };
}

export async function createExpense(user: SessionUser, i: ExpenseInput) {
  await checked(i);
  return db.$transaction(async (tx) => {
    await assertOpenPeriod(i.expenseDate, tx);
    const { number } = await nextNumber(tx, "EXPENSE", i.expenseDate, "EXP", 5);
    const row = await tx.expense.create({
      data: {
        number, claimantId: i.claimantId || null, departmentId: i.departmentId || null, project: i.project, category: i.category, vendorName: i.vendorName, description: i.description,
        expenseDate: i.expenseDate, amount: i.amount.toFixed(2), gstAmount: D(i.gstAmount).toFixed(2), receiptUrl: i.receiptUrl, receiptName: i.receiptName,
        reimbursable: i.reimbursable ?? !!i.claimantId, status: "SUBMITTED", createdById: user.uid,
      },
    });
    await finAudit(tx, user, "expense.create", "Expense", row.id, `${number} ${row.category} ${row.amount}`, { after: snap(row) });
    return plain(row);
  });
}

export async function updateExpense(user: SessionUser, id: string, i: ExpenseInput) {
  await checked(i);
  return db.$transaction(async (tx) => {
    const before = await tx.expense.findUnique({ where: { id } });
    if (!before) throw notFound("Expense not found.");
    if (before.status !== "SUBMITTED") throw badRequest("Only a claim that is still waiting for a decision can be edited.");
    await assertOpenPeriod(before.expenseDate, tx);
    await assertOpenPeriod(i.expenseDate, tx);
    const row = await tx.expense.update({
      where: { id },
      data: {
        claimantId: i.claimantId || null, departmentId: i.departmentId || null, project: i.project, category: i.category, vendorName: i.vendorName, description: i.description,
        expenseDate: i.expenseDate, amount: i.amount.toFixed(2), gstAmount: D(i.gstAmount).toFixed(2), receiptUrl: i.receiptUrl, receiptName: i.receiptName, reimbursable: i.reimbursable ?? !!i.claimantId,
      },
    });
    await finAudit(tx, user, "expense.update", "Expense", id, row.number, { before: snap(before), after: snap(row) });
    return plain(row);
  });
}

export async function decideExpense(user: SessionUser, id: string, d: z.infer<typeof decisionSchema>) {
  return db.$transaction(async (tx) => {
    const e = await tx.expense.findUnique({ where: { id } });
    if (!e) throw notFound("Expense not found.");
    if (e.status !== "SUBMITTED") throw badRequest("This claim has already been decided.");
    await assertOpenPeriod(e.expenseDate, tx);
    if (d.decision === "REJECT" && d.note.length < 3) throw badRequest("Give a reason for rejecting.", { note: "A reason is required" });
    // maker-checker: above the approval limit the approver must be a different person from whoever entered the claim
    if (d.decision === "APPROVE" && (await needsChecker(e.amount, tx))) assertChecker(user, e.createdById);
    const row = await tx.expense.update({ where: { id }, data: { status: d.decision === "APPROVE" ? "APPROVED" : "REJECTED", decidedById: user.uid, decidedAt: new Date(), decisionNote: d.note } });
    if (d.decision === "APPROVE" && D(e.gstAmount).gt(0)) {
      // The GST on a claim is one amount with no split. Employee claims are almost always intra-state, so it is shared equally between CGST and SGST.
      const g = D(e.gstAmount), cgst = r2(g.div(2)), sgst = g.minus(cgst);
      const taxable = D(e.amount).minus(g);
      const half = taxable.isZero() ? D(0) : r2(g.div(taxable).times(50));   // each head's rate: half of GST / taxable
      const common = { kind: "INPUT" as const, entryDate: e.expenseDate, refType: "EXPENSE", refId: e.id, partyName: e.vendorName, partyGstin: "", rate: half };
      // `taxable` is recorded once per document (on the CGST row); the SGST row carries 0
      await postTax(tx, [{ ...common, head: "CGST", amount: cgst, taxable }, { ...common, head: "SGST", amount: sgst, taxable: 0 }]);
    }
    await finAudit(tx, user, d.decision === "APPROVE" ? "expense.approve" : "expense.reject", "Expense", id, `${e.number} ${d.note}`.trim(), { before: snap(e), after: snap(row) });
    return plain(row);
  });
}

export async function voidExpense(user: SessionUser, id: string, reason: string) {
  return db.$transaction(async (tx) => {
    const e = await tx.expense.findUnique({ where: { id } });
    if (!e) throw notFound("Expense not found.");
    if (e.status === "VOID") throw badRequest("This claim is already void.");
    if (e.status === "PAID") throw badRequest("Void the payment first, then the claim.");
    await assertOpenPeriod(e.expenseDate, tx);
    const row = await tx.expense.update({ where: { id }, data: { status: "VOID", voidedAt: new Date(), voidReason: reason } });
    await voidTax(tx, "EXPENSE", id);
    await finAudit(tx, user, "expense.void", "Expense", id, `${e.number}: ${reason}`, { before: snap(e), after: snap(row), reason });
    return plain(row);
  });
}
