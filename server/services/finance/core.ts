/**
 * Shared plumbing for every Finance service: audit trail with before/after values, period lock, never-reused number series,
 * the tax ledger writer, maker-checker and the company profile. Every Finance service goes through these so the controls cannot be skipped.
 */
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { badRequest, forbidden } from "@/lib/api";
import { can } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";
import { D, Decimal, num, r2, type Num } from "@/lib/finance/money";
import { formatNumber, fyOf, periodOf } from "@/lib/finance/india";

export type Tx = Prisma.TransactionClient;
export type Db = Tx | typeof db;

/* ------------------------------------------------------------------ input helpers */

/** "2026-12-04" or a full ISO date; becomes a local-midnight Date. */
export const dateInput = z.string().min(8, "Enter a date").transform((v, ctx) => {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00`) : new Date(v);
  if (Number.isNaN(d.getTime())) { ctx.addIssue({ code: "custom", message: "Enter a valid date" }); return z.NEVER; }
  return d;
});
/** Money from the browser: a number or a numeric string, never negative, at most 2 decimals kept. */
export const moneyInput = z.union([z.string(), z.number()]).transform((v, ctx) => {
  const d = D(typeof v === "string" ? v.replace(/,/g, "").trim() : v);
  if (d.isNegative()) { ctx.addIssue({ code: "custom", message: "Cannot be negative" }); return z.NEVER; }
  return r2(d);
});
export const cleanText = (max = 200) => z.string().trim().max(max).default("");

/* ------------------------------------------------------------------ audit trail */

/**
 * One audit row per finance action, with who, what, and the before/after values. Unlike the portal-wide audit() helper this one is NOT best-effort:
 * if the row cannot be written, the action fails (pass the transaction so the change and its audit row commit together).
 */
export async function finAudit(client: Db, user: SessionUser, action: string, entity: string, entityId: string, detail = "", meta?: { before?: unknown; after?: unknown; [k: string]: unknown }) {
  await client.auditLog.create({
    data: { actorId: user.uid, action: `finance.${action}`, entity, entityId, detail: detail.slice(0, 500), meta: meta ? (JSON.parse(JSON.stringify(meta)) as Prisma.InputJsonValue) : undefined },
  });
}

/** Plain-JSON snapshot of a record for audit before/after values (Decimals become strings, dates ISO). */
export const snap = <T,>(row: T): unknown => JSON.parse(JSON.stringify(row));

/* ------------------------------------------------------------------ company profile and controls */

export async function getCompany(client: Db = db) {
  return (await client.companyProfile.findUnique({ where: { id: "company" } })) ?? (await client.companyProfile.create({ data: { id: "company" } }));
}

/** Nothing dated on or before the lock date may be created, changed or voided. Call it for the date of the document being touched. */
export async function assertOpenPeriod(date: Date | string, client: Db = db) {
  const c = await getCompany(client);
  if (c.lockedUntil && new Date(date).getTime() <= c.lockedUntil.getTime())
    throw badRequest(`This period is closed (locked until ${c.lockedUntil.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}). Ask a Super Admin to reopen it.`);
}

/** Maker-checker: above the approval limit a second person must approve. Returns whether this amount needs one. */
export async function needsChecker(amount: Num, client: Db = db) {
  const c = await getCompany(client);
  return D(amount).gt(D(c.approvalLimit));
}
/** The checker must be a different person from the maker (and must hold the approve permission). */
export function assertChecker(user: SessionUser, makerId: string | null | undefined) {
  if (!can(user.roles, "finance.approve")) throw forbidden("You do not have permission to approve.");
  if (makerId && makerId === user.uid) throw badRequest("A second person must approve this (maker-checker): you cannot approve what you created.");
}

/* ------------------------------------------------------------------ number series */

/**
 * Next number of a series, e.g. NXT/2026-27/0001. The counter is incremented atomically inside the caller's transaction, a cancelled or voided
 * document keeps its number, and no code path ever decrements or reuses one. kind = INVOICE | BILL | EXPENSE ...
 */
export async function nextNumber(tx: Tx, kind: string, date: Date, prefix: string, padding = 4) {
  const fy = fyOf(date);
  const key = `${kind}:${fy}`;
  await tx.numberSeries.upsert({ where: { key }, update: {}, create: { key, prefix, next: 1, padding } });
  // an atomic increment: two requests at the same moment can never get the same value
  const row = await tx.numberSeries.update({ where: { key }, data: { next: { increment: 1 } } });
  return { number: formatNumber(row.prefix, fy, row.next - 1, row.padding), series: key };
}

/** A plain sequential code that is not tied to a financial year, e.g. CUST-0001, VEND-0001. Same atomic, never-reused counter. */
export async function nextCode(tx: Tx, kind: string, prefix: string, padding = 4) {
  await tx.numberSeries.upsert({ where: { key: kind }, update: {}, create: { key: kind, prefix, next: 1, padding } });
  const row = await tx.numberSeries.update({ where: { key: kind }, data: { next: { increment: 1 } } });
  return `${row.prefix}-${String(row.next - 1).padStart(row.padding, "0")}`;
}

/* ------------------------------------------------------------------ tax ledger */

export type TaxPost = { kind: "OUTPUT" | "INPUT" | "TDS_DEDUCTED" | "TDS_RECEIVABLE"; head: "CGST" | "SGST" | "IGST" | "TDS"; entryDate: Date; amount: Num; taxable?: Num; rate?: Num; hsn?: string; refType: string; refId: string; partyName?: string; partyGstin?: string; section?: string };

export async function postTax(tx: Tx, entries: TaxPost[]) {
  const rows = entries.filter((e) => !D(e.amount).isZero());
  if (!rows.length) return;
  await tx.taxLedgerEntry.createMany({
    data: rows.map((e) => ({
      kind: e.kind, head: e.head, period: periodOf(e.entryDate), entryDate: e.entryDate, hsn: e.hsn ?? "", rate: r2(e.rate ?? 0).toFixed(2), taxable: r2(e.taxable ?? 0).toFixed(2),
      amount: r2(e.amount).toFixed(2), refType: e.refType, refId: e.refId, partyName: e.partyName ?? "", partyGstin: e.partyGstin ?? "", section: e.section ?? "",
    })),
  });
}
/** Cancelling / voiding a document keeps its tax rows (audit trail) but marks them so totals ignore them. */
export async function voidTax(tx: Tx, refType: string, refId: string) {
  await tx.taxLedgerEntry.updateMany({ where: { refType, refId, voidedAt: null }, data: { voidedAt: new Date() } });
}

/* ------------------------------------------------------------------ serialising for JSON */

/** Prisma Decimal / Date rows to plain JSON with money as numbers rounded to 2 places (display only: never feed these back into arithmetic). */
export function plain<T>(row: T): T {
  const walk = (v: unknown): unknown => {
    if (v === null || v === undefined) return v;
    if (Decimal.isDecimal(v)) return num(v as Num);
    if (v instanceof Date) return v.toISOString();
    if (Array.isArray(v)) return v.map(walk);
    if (typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(row) as T;
}

export const FINANCE_CATEGORIES = ["Salaries & benefits", "Rent & utilities", "Software & subscriptions", "Hardware & equipment", "Travel", "Meals & entertainment", "Marketing", "Professional fees", "Training", "Office supplies", "Insurance", "Taxes & compliance", "Other"];
export const EXPENSE_METHODS = ["BANK_TRANSFER", "UPI", "CARD", "CASH", "CHEQUE"];
