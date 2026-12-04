/**
 * Money received against sales invoices. Maker-checker: a receipt above the company's approval limit waits for a second person
 * (POST /payments/[id]/approve, which calls settleInvoicePayment); smaller ones post immediately.
 * Exported contract used by the shared payment approve / void routes: settleInvoicePayment and reverseInvoicePayment.
 */
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, notFound } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { D, Decimal, fixed, r2 } from "@/lib/finance/money";
import { formatMoney } from "@/lib/finance/money";
import { assertOpenPeriod, cleanText, dateInput, EXPENSE_METHODS, finAudit, moneyInput, needsChecker, snap, type Tx } from "./core";
import { getInvoice } from "./invoices";

export const invoicePaymentSchema = z.object({
  amount: moneyInput,
  tdsAmount: moneyInput.default(r2(0)),
  paidOn: dateInput,
  method: z.enum(EXPENSE_METHODS as [string, ...string[]]).default("BANK_TRANSFER"),
  reference: cleanText(80),
  note: cleanText(300),
  bankAccountId: z.string().nullable().optional(),
});
export type InvoicePaymentInput = z.infer<typeof invoicePaymentSchema>;

const EPS = new Decimal("0.005");

export async function recordInvoicePayment(user: SessionUser, invoiceId: string, input: InvoicePaymentInput) {
  const total = D(input.amount).plus(input.tdsAmount);
  if (D(input.amount).lte(0) && D(input.tdsAmount).lte(0)) throw badRequest("Enter the amount received.", { amount: "Enter an amount" });
  await assertOpenPeriod(input.paidOn);
  await db.$transaction(async (tx) => {
    const inv = await tx.invoice.findUnique({ where: { id: invoiceId } });
    if (!inv) throw notFound("Invoice not found.");
    if (!inv.number || !["SENT", "VIEWED", "PARTIALLY_PAID"].includes(inv.status)) throw badRequest("Payments can only be recorded against an open, issued invoice.");
    const pending = await tx.payment.aggregate({ where: { invoiceId, status: "PENDING_APPROVAL" }, _sum: { amount: true, tdsAmount: true } });
    const balance = D(inv.total).minus(inv.amountPaid).minus(pending._sum.amount ?? 0).minus(pending._sum.tdsAmount ?? 0);
    if (total.gt(balance.plus(EPS))) throw badRequest(`This is more than the balance due (${formatMoney(balance.toFixed(2), inv.currency)}, including payments awaiting approval).`, { amount: "More than the balance due" });
    if (input.bankAccountId && !(await tx.bankAccount.findUnique({ where: { id: input.bankAccountId } }))) throw badRequest("Choose a valid bank account.", { bankAccountId: "Not found" });
    const inr = inv.currency === "INR" ? total : total.times(inv.exchangeRate);
    const wait = await needsChecker(inr, tx);
    const p = await tx.payment.create({
      data: { direction: "IN", invoiceId, amount: fixed(input.amount), tdsAmount: fixed(input.tdsAmount), paidOn: input.paidOn, method: input.method, reference: input.reference, note: input.note, bankAccountId: input.bankAccountId ?? null, makerId: user.uid, status: wait ? "PENDING_APPROVAL" : "POSTED", checkerId: wait ? null : user.uid, checkedAt: wait ? null : new Date() },
    });
    if (wait) await finAudit(tx, user, "payment.create_pending", "Payment", p.id, `Receipt of ${formatMoney(input.amount, inv.currency)} against ${inv.number} awaits a second approver`, { after: snap(p) });
    else await settleInvoicePayment(tx, user, p.id);
  }, { timeout: 20_000 });
  return getInvoice(invoiceId);
}

/** Called inside the caller's transaction when an IN payment becomes POSTED. Updates the invoice, the bank book and the TDS ledger. */
export async function settleInvoicePayment(tx: Tx, user: SessionUser, paymentId: string): Promise<void> {
  const p = await tx.payment.findUnique({ where: { id: paymentId }, include: { invoice: true } });
  if (!p || p.direction !== "IN" || !p.invoice) throw badRequest("This is not a payment against an invoice.");
  if (p.status !== "POSTED") throw badRequest("The payment must be posted first.");
  const inv = p.invoice;
  const paid = D(inv.amountPaid).plus(p.amount).plus(p.tdsAmount);
  if (paid.gt(D(inv.total).plus(EPS))) throw badRequest("This payment is more than the balance now due on the invoice.");
  const full = paid.gte(D(inv.total).minus(EPS));
  // optimistic guard: if another payment landed at the same moment, the row no longer matches and we stop instead of double counting
  const res = await tx.invoice.updateMany({ where: { id: inv.id, amountPaid: inv.amountPaid }, data: { amountPaid: paid.toFixed(2), status: full ? "PAID" : "PARTIALLY_PAID" } });
  if (res.count !== 1) throw badRequest("Another payment was recorded at the same time. Reload and try again.");

  if (p.bankAccountId) {
    const inr = inv.currency === "INR" ? D(p.amount) : D(p.amount).times(inv.exchangeRate);
    await tx.bankEntry.create({
      data: { accountId: p.bankAccountId, entryDate: p.paidOn, description: `Receipt ${inv.number}`, reference: p.reference, amount: r2(inr).toFixed(2), source: "PAYMENT", reconciled: true, matchedType: "PAYMENT", matchedId: p.id, reconciledAt: new Date(), createdById: user.uid },
    });
  }
  if (!D(p.tdsAmount).isZero()) {
    const billTo = (inv.billTo ?? {}) as { name?: string; gstin?: string };
    await tx.taxLedgerEntry.create({
      data: { kind: "TDS_RECEIVABLE", head: "TDS", period: `${p.paidOn.getFullYear()}-${String(p.paidOn.getMonth() + 1).padStart(2, "0")}`, entryDate: p.paidOn, amount: fixed(p.tdsAmount), taxable: fixed(p.amount), refType: "PAYMENT", refId: p.id, partyName: billTo.name ?? "", partyGstin: billTo.gstin ?? "" },
    });
  }
  await finAudit(tx, user, "payment.post", "Payment", p.id, `Received ${formatMoney(p.amount.toString(), inv.currency)}${D(p.tdsAmount).isZero() ? "" : ` (+ TDS ${formatMoney(p.tdsAmount.toString(), inv.currency)})`} against ${inv.number}`, { after: snap({ invoice: inv.number, amount: p.amount, tds: p.tdsAmount, invoiceStatus: full ? "PAID" : "PARTIALLY_PAID" }) });
}

/** Called inside the caller's transaction when a POSTED IN payment is voided. */
export async function reverseInvoicePayment(tx: Tx, user: SessionUser, paymentId: string, reason: string): Promise<void> {
  const p = await tx.payment.findUnique({ where: { id: paymentId }, include: { invoice: true } });
  if (!p || p.direction !== "IN" || !p.invoice) throw badRequest("This is not a payment against an invoice.");
  const inv = p.invoice;
  await assertOpenPeriod(p.paidOn, tx);
  const wasPosted = p.status === "POSTED";
  if (wasPosted) {
    const paid = Decimal.max(D(inv.amountPaid).minus(p.amount).minus(p.tdsAmount), 0);
    const status = paid.lte(EPS) ? (inv.viewedAt ? "VIEWED" : "SENT") : "PARTIALLY_PAID";
    await tx.invoice.update({ where: { id: inv.id }, data: { amountPaid: paid.toFixed(2), status } });
    await tx.bankEntry.updateMany({ where: { matchedType: "PAYMENT", matchedId: p.id, voidedAt: null }, data: { voidedAt: new Date() } });
    await tx.taxLedgerEntry.updateMany({ where: { refType: "PAYMENT", refId: p.id, voidedAt: null }, data: { voidedAt: new Date() } });
  }
  await tx.payment.update({ where: { id: p.id }, data: { status: "VOID", voidedAt: new Date(), voidReason: reason } });
  await finAudit(tx, user, "payment.void", "Payment", p.id, `Receipt against ${inv.number} voided: ${reason}`, { before: snap({ status: p.status, amount: p.amount }), after: { status: "VOID", reason } });
}

