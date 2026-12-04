/**
 * Payments, both directions. OUT payments (bills, employee claims) are built here; IN payments (invoices) are created by the invoice service and
 * settled / reversed by invoice-payments.ts. Approve / reject / void are shared. Maker-checker: above the approval limit a different person approves.
 */
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, notFound } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { D, r2 } from "@/lib/finance/money";
import { billOutstanding, billStatusFor } from "@/lib/finance/ops";
import { assertChecker, assertOpenPeriod, dateInput, EXPENSE_METHODS, finAudit, moneyInput, needsChecker, plain, snap, type Tx } from "./core";
import { reverseInvoicePayment, settleInvoicePayment } from "./invoice-payments";

export const paymentSchema = z.object({
  amount: moneyInput.refine((v) => v.gt(0), "Amount must be more than zero"),
  paidOn: dateInput,
  method: z.enum(EXPENSE_METHODS as [string, ...string[]]).default("BANK_TRANSFER"),
  reference: z.string().trim().max(100).default(""),
  note: z.string().trim().max(300).default(""),
  bankAccountId: z.string().optional().nullable(),
});
export const reasonSchema = z.object({ reason: z.string().trim().min(3, "Give a reason (at least 3 characters)").max(300) });
export const noteSchema = z.object({ note: z.string().trim().max(300).default("") });

/* ------------------------------------------------------------------ settling an OUT payment */

async function bankLine(tx: Tx, user: SessionUser, p: { id: string; bankAccountId: string | null; amount: unknown; paidOn: Date; reference: string }, description: string) {
  if (!p.bankAccountId) return;
  await tx.bankEntry.create({
    data: { accountId: p.bankAccountId, entryDate: p.paidOn, description, reference: p.reference, amount: D(p.amount as string).negated().toFixed(2), source: "PAYMENT", reconciled: true, matchedType: "PAYMENT", matchedId: p.id, reconciledAt: new Date(), createdById: user.uid },
  });
}

/** Called inside a transaction when an OUT payment is POSTED. Updates the bill (or claim) and writes the bank line. */
export async function settleOutPayment(tx: Tx, user: SessionUser, paymentId: string) {
  const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
  if (p.billId) {
    const bill = await tx.bill.findUniqueOrThrow({ where: { id: p.billId }, include: { vendor: true } });
    const paid = r2(D(bill.amountPaid).plus(D(p.amount)));
    const status = billStatusFor(bill.total, bill.tdsAmount, paid);
    await tx.bill.update({ where: { id: bill.id }, data: { amountPaid: paid.toFixed(2), status } });
    await bankLine(tx, user, p, `Paid ${bill.vendor.name} (${bill.number})`);
  } else if (p.claimId) {
    const claim = await tx.expense.update({ where: { id: p.claimId }, data: { status: "PAID", paidOn: p.paidOn }, include: { claimant: { select: { name: true } } } });
    await bankLine(tx, user, p, `Reimbursed ${claim.claimant?.name ?? "claim"} (${claim.number})`);
  }
}

async function unsettleOutPayment(tx: Tx, paymentId: string) {
  const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
  if (p.billId) {
    const bill = await tx.bill.findUniqueOrThrow({ where: { id: p.billId } });
    const paid = r2(D(bill.amountPaid).minus(D(p.amount)));
    const safe = paid.isNegative() ? D(0) : paid;
    if (bill.status !== "VOID") await tx.bill.update({ where: { id: bill.id }, data: { amountPaid: safe.toFixed(2), status: billStatusFor(bill.total, bill.tdsAmount, safe) } });
    else await tx.bill.update({ where: { id: bill.id }, data: { amountPaid: safe.toFixed(2) } });
  } else if (p.claimId) {
    await tx.expense.update({ where: { id: p.claimId }, data: { status: "APPROVED", paidOn: null } });
  }
  await tx.bankEntry.updateMany({ where: { matchedType: "PAYMENT", matchedId: paymentId, voidedAt: null }, data: { voidedAt: new Date() } });
}

/* ------------------------------------------------------------------ creating OUT payments */

type PayInput = z.infer<typeof paymentSchema>;

async function checkBank(tx: Tx, id?: string | null) {
  if (!id) return null;
  const a = await tx.bankAccount.findUnique({ where: { id } });
  if (!a || !a.active) throw badRequest("Choose an active bank or cash account.", { bankAccountId: "Choose an active account" });
  return a.id;
}

export async function payBill(user: SessionUser, billId: string, input: PayInput) {
  return db.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: billId }, include: { vendor: true } });
    if (!bill) throw notFound("Bill not found.");
    if (!["APPROVED", "PARTIALLY_PAID"].includes(bill.status)) throw badRequest("Only an approved bill with an amount outstanding can be paid.");
    await assertOpenPeriod(input.paidOn, tx);
    // payments waiting for a checker are part of what is already committed, so two pending payments cannot overpay the bill
    const pending = await tx.payment.aggregate({ where: { billId, status: "PENDING_APPROVAL" }, _sum: { amount: true } });
    const left = D(billOutstanding(bill.total, bill.tdsAmount, bill.amountPaid)).minus(D(pending._sum.amount ?? 0));
    if (input.amount.gt(left)) throw badRequest(`This is more than the amount outstanding (${r2(left).toFixed(2)}).`, { amount: `At most ${r2(left).toFixed(2)}` });
    const bankAccountId = await checkBank(tx, input.bankAccountId);
    const needs = await needsChecker(input.amount, tx);
    const p = await tx.payment.create({
      data: { direction: "OUT", billId, amount: input.amount.toFixed(2), paidOn: input.paidOn, method: input.method, reference: input.reference, note: input.note, bankAccountId, makerId: user.uid, status: needs ? "PENDING_APPROVAL" : "POSTED" },
    });
    if (!needs) await settleOutPayment(tx, user, p.id);
    await finAudit(tx, user, needs ? "payment.create_pending" : "payment.create", "Payment", p.id, `${bill.number} ${bill.vendor.name} ${p.amount}`, { after: snap(p), awaitingSecondApprover: needs });
    return plain({ payment: p, awaitingApproval: needs });
  });
}

export async function payClaim(user: SessionUser, claimId: string, input: PayInput) {
  return db.$transaction(async (tx) => {
    const c = await tx.expense.findUnique({ where: { id: claimId } });
    if (!c) throw notFound("Claim not found.");
    if (c.status !== "APPROVED") throw badRequest("Only an approved claim can be paid.");
    if (!c.reimbursable || !c.claimantId) throw badRequest("This is a company expense with nobody to reimburse.");
    const open = await tx.payment.count({ where: { claimId, status: { in: ["PENDING_APPROVAL", "POSTED"] } } });
    if (open) throw badRequest("A payment for this claim already exists.");
    await assertOpenPeriod(input.paidOn, tx);
    const bankAccountId = await checkBank(tx, input.bankAccountId);
    const amount = D(c.amount);
    const needs = await needsChecker(amount, tx);
    const p = await tx.payment.create({
      data: { direction: "OUT", claimId, amount: amount.toFixed(2), paidOn: input.paidOn, method: input.method, reference: input.reference, note: input.note, bankAccountId, makerId: user.uid, status: needs ? "PENDING_APPROVAL" : "POSTED" },
    });
    if (!needs) await settleOutPayment(tx, user, p.id);
    await finAudit(tx, user, needs ? "payment.create_pending" : "payment.create", "Payment", p.id, `${c.number} reimbursement ${p.amount}`, { after: snap(p), awaitingSecondApprover: needs });
    return plain({ payment: p, awaitingApproval: needs });
  });
}

/* ------------------------------------------------------------------ approve / reject / void (both directions) */

export async function approvePayment(user: SessionUser, id: string) {
  return db.$transaction(async (tx) => {
    const p = await tx.payment.findUnique({ where: { id } });
    if (!p) throw notFound("Payment not found.");
    if (p.status !== "PENDING_APPROVAL") throw badRequest("This payment is not waiting for approval.");
    assertChecker(user, p.makerId);
    await assertOpenPeriod(p.paidOn, tx);
    const row = await tx.payment.update({ where: { id }, data: { status: "POSTED", checkerId: user.uid, checkedAt: new Date() } });
    if (p.direction === "IN") await settleInvoicePayment(tx, user, id);
    else await settleOutPayment(tx, user, id);
    await finAudit(tx, user, "payment.approve", "Payment", id, `${p.direction} ${p.amount}`, { before: snap(p), after: snap(row) });
    return plain({ payment: row });
  });
}

export async function rejectPayment(user: SessionUser, id: string, note: string) {
  return db.$transaction(async (tx) => {
    const p = await tx.payment.findUnique({ where: { id } });
    if (!p) throw notFound("Payment not found.");
    if (p.status !== "PENDING_APPROVAL") throw badRequest("This payment is not waiting for approval.");
    assertChecker(user, p.makerId);
    const row = await tx.payment.update({ where: { id }, data: { status: "REJECTED", checkerId: user.uid, checkedAt: new Date(), note: note || p.note } });
    await finAudit(tx, user, "payment.reject", "Payment", id, `${p.direction} ${p.amount} ${note}`.trim(), { before: snap(p), after: snap(row) });
    return plain({ payment: row });
  });
}

export async function voidPayment(user: SessionUser, id: string, reason: string) {
  return db.$transaction(async (tx) => {
    const p = await tx.payment.findUnique({ where: { id } });
    if (!p) throw notFound("Payment not found.");
    if (p.status !== "POSTED") throw badRequest("Only a posted payment can be voided (reject one that is still waiting for approval).");
    await assertOpenPeriod(p.paidOn, tx);
    const row = await tx.payment.update({ where: { id }, data: { status: "VOID", voidedAt: new Date(), voidReason: reason } });
    if (p.direction === "IN") await reverseInvoicePayment(tx, user, id, reason);
    else await unsettleOutPayment(tx, id);
    await finAudit(tx, user, "payment.void", "Payment", id, `${p.direction} ${p.amount}: ${reason}`, { before: snap(p), after: snap(row), reason });
    return plain({ payment: row });
  });
}

/** The approvals queue: payments waiting for a second person, both directions. */
export async function pendingPayments(uid: string) {
  const rows = await db.payment.findMany({
    where: { status: "PENDING_APPROVAL" }, orderBy: { createdAt: "asc" },
    include: { invoice: { select: { number: true, billTo: true } }, bill: { select: { number: true, vendor: { select: { name: true } } } }, claim: { select: { number: true, claimant: { select: { name: true } } } } },
  });
  const makers = await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.makerId))] } }, select: { id: true, name: true } });
  const name = new Map(makers.map((m) => [m.id, m.name]));
  return plain(rows.map((r) => ({
    id: r.id, direction: r.direction, amount: r.amount, paidOn: r.paidOn, method: r.method, reference: r.reference, createdAt: r.createdAt,
    document: r.invoice?.number ?? r.bill?.number ?? r.claim?.number ?? "",
    party: r.invoice ? String((r.invoice.billTo as { name?: string } | null)?.name ?? "") : r.bill?.vendor.name ?? r.claim?.claimant?.name ?? "",
    makerId: r.makerId, makerName: name.get(r.makerId) ?? "", canApprove: r.makerId !== uid,
  })));
}
