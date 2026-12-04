/** Bank and cash book: accounts, entries (manual and CSV), balances and reconciliation. Entries are voided, never deleted. */
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, notFound } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { D, r2 } from "@/lib/finance/money";
import { dedupeKey, matchCandidates, parseStatement, type MatchCandidate } from "@/lib/finance/bank-csv";
import { assertOpenPeriod, cleanText, dateInput, finAudit, getCompany, moneyInput, plain, snap } from "./core";

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/* ------------------------------------------------------------------ accounts */

export const accountSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(80),
  kind: z.enum(["BANK", "CASH"]).default("BANK"),
  accountNo: cleanText(30),
  openingBalance: z.union([z.string(), z.number()]).transform((v) => r2(D(typeof v === "string" ? v.replace(/,/g, "") : v))).default(D(0)),
  openingDate: dateInput.optional(),
  active: z.boolean().default(true),
});

export async function listAccounts() {
  const [accounts, sums] = await Promise.all([
    db.bankAccount.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.bankEntry.groupBy({ by: ["accountId", "reconciled"], where: { voidedAt: null }, _sum: { amount: true }, _count: true }),
  ]);
  return accounts.map((a) => {
    const rec = sums.find((s) => s.accountId === a.id && s.reconciled), un = sums.find((s) => s.accountId === a.id && !s.reconciled);
    const reconciled = D(rec?._sum.amount ?? 0), unreconciled = D(un?._sum.amount ?? 0);
    return {
      ...plain(a), balance: r2(D(a.openingBalance).plus(reconciled).plus(unreconciled)).toNumber(), reconciledBalance: r2(D(a.openingBalance).plus(reconciled)).toNumber(),
      unreconciledTotal: r2(unreconciled).toNumber(), unreconciledCount: un?._count ?? 0,
    };
  });
}

export async function createAccount(user: SessionUser, i: z.infer<typeof accountSchema>) {
  return db.$transaction(async (tx) => {
    const row = await tx.bankAccount.create({ data: { name: i.name, kind: i.kind, accountNo: i.accountNo, openingBalance: D(i.openingBalance).toFixed(2), openingDate: i.openingDate ?? new Date(), active: i.active } });
    await finAudit(tx, user, "bank_account.create", "BankAccount", row.id, row.name, { after: snap(row) });
    return plain(row);
  });
}

export async function updateAccount(user: SessionUser, id: string, raw: Record<string, unknown>) {
  const before = await db.bankAccount.findUnique({ where: { id } });
  if (!before) throw notFound("Account not found.");
  const i = accountSchema.parse({ name: before.name, kind: before.kind, accountNo: before.accountNo, openingBalance: before.openingBalance.toString(), openingDate: before.openingDate.toISOString(), active: before.active, ...raw });
  const used = await db.bankEntry.count({ where: { accountId: id, voidedAt: null } });
  if (used && !D(i.openingBalance).eq(D(before.openingBalance))) throw badRequest("The opening balance cannot change once entries exist.", { openingBalance: "Locked: this account has entries" });
  return db.$transaction(async (tx) => {
    const row = await tx.bankAccount.update({ where: { id }, data: { name: i.name, kind: i.kind, accountNo: i.accountNo, active: i.active, openingBalance: D(i.openingBalance).toFixed(2), ...(i.openingDate && !used ? { openingDate: i.openingDate } : {}) } });
    await finAudit(tx, user, before.active !== row.active ? (row.active ? "bank_account.reactivate" : "bank_account.deactivate") : "bank_account.update", "BankAccount", id, row.name, { before: snap(before), after: snap(row) });
    return plain(row);
  });
}

/* ------------------------------------------------------------------ entries */

export const entrySchema = z.object({
  accountId: z.string().min(1, "Choose an account"),
  entryDate: dateInput,
  description: z.string().trim().min(2, "Describe the entry").max(300),
  reference: cleanText(100),
  direction: z.enum(["IN", "OUT"]),
  amount: moneyInput.refine((v) => v.gt(0), "Amount must be more than zero"),
});

export async function listEntries(accountId: string, opts: { status?: string; from?: string; to?: string } = {}) {
  if (!(await db.bankAccount.findUnique({ where: { id: accountId }, select: { id: true } }))) throw notFound("Account not found.");
  const rows = await db.bankEntry.findMany({
    where: {
      accountId,
      ...(opts.status === "unreconciled" ? { reconciled: false, voidedAt: null } : opts.status === "reconciled" ? { reconciled: true, voidedAt: null } : {}),
      ...(opts.from || opts.to ? { entryDate: { ...(opts.from ? { gte: new Date(`${opts.from}T00:00:00`) } : {}), ...(opts.to ? { lte: new Date(`${opts.to}T23:59:59`) } : {}) } } : {}),
    },
    orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }], take: 1500,
  });
  return plain(rows);
}

export async function createEntry(user: SessionUser, i: z.infer<typeof entrySchema>) {
  return db.$transaction(async (tx) => {
    const acc = await tx.bankAccount.findUnique({ where: { id: i.accountId } });
    if (!acc || !acc.active) throw badRequest("Choose an active account.", { accountId: "Choose an active account" });
    await assertOpenPeriod(i.entryDate, tx);
    const amount = i.direction === "IN" ? D(i.amount) : D(i.amount).negated();
    const row = await tx.bankEntry.create({ data: { accountId: acc.id, entryDate: i.entryDate, description: i.description, reference: i.reference, amount: amount.toFixed(2), source: "MANUAL", createdById: user.uid } });
    await finAudit(tx, user, "bank_entry.create", "BankEntry", row.id, `${acc.name} ${row.amount} ${row.description}`, { after: snap(row) });
    return plain(row);
  });
}

export async function voidEntry(user: SessionUser, id: string, reason: string) {
  return db.$transaction(async (tx) => {
    const e = await tx.bankEntry.findUnique({ where: { id } });
    if (!e) throw notFound("Entry not found.");
    if (e.voidedAt) throw badRequest("This entry is already void.");
    if (e.source === "PAYMENT") throw badRequest("This line was created by a payment. Void the payment instead.");
    await assertOpenPeriod(e.entryDate, tx);
    const row = await tx.bankEntry.update({ where: { id }, data: { voidedAt: new Date(), reconciled: false, matchedType: "", matchedId: "", reconciledAt: null } });
    await finAudit(tx, user, "bank_entry.void", "BankEntry", id, `${e.description}: ${reason}`, { before: snap(e), after: snap(row), reason });
    return plain(row);
  });
}

/* ------------------------------------------------------------------ CSV import */

async function existingKeys(accountId: string) {
  const rows = await db.bankEntry.findMany({ where: { accountId, voidedAt: null }, select: { entryDate: true, amount: true, reference: true } });
  return new Set(rows.map((r) => dedupeKey(dayKey(r.entryDate), D(r.amount).toFixed(2), r.reference)));
}

/** Shows what an import would do, without writing anything. */
export async function previewImport(accountId: string, text: string) {
  const parsed = parseStatement(text);
  if (parsed.headerError) throw badRequest(parsed.headerError, { file: parsed.headerError });
  const seen = await existingKeys(accountId);
  const rows = parsed.rows.map((r) => {
    if (r.error) return r;
    const k = dedupeKey(r.date, r.amount, r.reference);
    if (seen.has(k)) return { ...r, duplicate: true };
    seen.add(k);
    return r;
  });
  return { rows, truncated: !!parsed.truncated, summary: { total: rows.length, valid: rows.filter((r) => !r.error && !r.duplicate).length, duplicates: rows.filter((r) => r.duplicate).length, errors: rows.filter((r) => r.error).length } };
}

export async function importStatement(user: SessionUser, accountId: string, text: string) {
  const acc = await db.bankAccount.findUnique({ where: { id: accountId } });
  if (!acc || !acc.active) throw badRequest("Choose an active account.");
  const prev = await previewImport(accountId, text);          // parsed again here: the browser's preview is never trusted
  const company = await getCompany();
  const good = prev.rows.filter((r) => !r.error && !r.duplicate && !(company.lockedUntil && new Date(`${r.date}T00:00:00`) <= company.lockedUntil));
  const closed = prev.rows.filter((r) => !r.error && !r.duplicate).length - good.length;
  if (!good.length) throw badRequest("There is nothing new to import.");
  return db.$transaction(async (tx) => {
    await tx.bankEntry.createMany({ data: good.map((r) => ({ accountId, entryDate: new Date(`${r.date}T00:00:00`), description: r.description, reference: r.reference, amount: r.amount, source: "CSV", createdById: user.uid })) });
    await finAudit(tx, user, "bank_entry.import", "BankAccount", accountId, `${acc.name}: ${good.length} lines imported, ${prev.summary.duplicates} duplicates and ${prev.summary.errors + closed} problem lines skipped`, { imported: good.length, duplicates: prev.summary.duplicates, errors: prev.summary.errors, closedPeriod: closed });
    return { imported: good.length, duplicates: prev.summary.duplicates, errors: prev.summary.errors, closedPeriod: closed };
  });
}

/* ------------------------------------------------------------------ reconciliation */

type Pool = (MatchCandidate & { signed: string })[];

async function candidatePool(): Promise<Pool> {
  const [matched, payments, expenses, bills] = await Promise.all([
    db.bankEntry.findMany({ where: { reconciled: true, voidedAt: null, matchedId: { not: "" } }, select: { matchedType: true, matchedId: true } }),
    db.payment.findMany({ where: { status: "POSTED" }, orderBy: { paidOn: "desc" }, take: 1500, include: { invoice: { select: { number: true } }, bill: { select: { number: true, vendor: { select: { name: true } } } }, claim: { select: { number: true } } } }),
    db.expense.findMany({ where: { status: { in: ["APPROVED", "PAID"] }, reimbursable: false }, orderBy: { expenseDate: "desc" }, take: 800 }),
    db.bill.findMany({ where: { status: "APPROVED" }, orderBy: { billDate: "desc" }, take: 800, include: { vendor: { select: { name: true } } } }),
  ]);
  const used = new Set(matched.map((m) => `${m.matchedType}:${m.matchedId}`));
  const pool: Pool = [];
  for (const p of payments) {
    if (used.has(`PAYMENT:${p.id}`)) continue;
    const doc = p.invoice?.number ?? p.bill?.number ?? p.claim?.number ?? "";
    pool.push({ type: "PAYMENT", id: p.id, date: dayKey(p.paidOn), amount: D(p.amount).toFixed(2), signed: (p.direction === "IN" ? D(p.amount) : D(p.amount).negated()).toFixed(2), label: `${p.direction === "IN" ? "Received" : "Paid"} ${doc} ${p.bill?.vendor.name ?? ""} ${p.reference}`.replace(/\s+/g, " ").trim() });
  }
  for (const e of expenses) if (!used.has(`EXPENSE:${e.id}`)) pool.push({ type: "EXPENSE", id: e.id, date: dayKey(e.expenseDate), amount: D(e.amount).toFixed(2), signed: D(e.amount).negated().toFixed(2), label: `Expense ${e.number} ${e.vendorName || e.category}`.trim() });
  for (const b of bills) {
    const open = r2(D(b.total).minus(D(b.tdsAmount)).minus(D(b.amountPaid)));
    if (!used.has(`BILL:${b.id}`) && open.gt(0)) pool.push({ type: "BILL", id: b.id, date: dayKey(b.billDate), amount: open.toFixed(2), signed: open.negated().toFixed(2), label: `Bill ${b.number} ${b.vendor.name}` });
  }
  return pool;
}

/** Unreconciled lines of an account, each with the documents it could be matched to. */
export async function reconciliationView(accountId: string) {
  const acc = (await listAccounts()).find((a) => a.id === accountId);
  if (!acc) throw notFound("Account not found.");
  const [entries, pool] = await Promise.all([
    db.bankEntry.findMany({ where: { accountId, reconciled: false, voidedAt: null }, orderBy: { entryDate: "desc" }, take: 300 }),
    candidatePool(),
  ]);
  const items = entries.map((e) => ({ ...plain(e), candidates: matchCandidates({ date: dayKey(e.entryDate), amount: D(e.amount).toFixed(2) }, pool) }));
  return { account: acc, items };
}

export const matchSchema = z.object({ type: z.enum(["PAYMENT", "EXPENSE", "BILL"]), id: z.string().min(1) });

export async function matchEntry(user: SessionUser, entryId: string, m: z.infer<typeof matchSchema>) {
  const e = await db.bankEntry.findUnique({ where: { id: entryId } });
  if (!e || e.voidedAt) throw notFound("Entry not found.");
  if (e.reconciled) throw badRequest("This line is already matched.");
  const pool = await candidatePool();
  const hit = matchCandidates({ date: dayKey(e.entryDate), amount: D(e.amount).toFixed(2) }, pool).find((c) => c.type === m.type && c.id === m.id);
  if (!hit) throw badRequest("That document no longer matches this line (amount, date or already used).");
  return db.$transaction(async (tx) => {
    const row = await tx.bankEntry.update({ where: { id: entryId }, data: { reconciled: true, matchedType: m.type, matchedId: m.id, reconciledAt: new Date() } });
    await finAudit(tx, user, "bank_entry.match", "BankEntry", entryId, `${hit.label}`, { before: snap(e), after: snap(row) });
    return plain(row);
  });
}

export async function unmatchEntry(user: SessionUser, entryId: string) {
  const e = await db.bankEntry.findUnique({ where: { id: entryId } });
  if (!e || e.voidedAt) throw notFound("Entry not found.");
  if (!e.reconciled) throw badRequest("This line is not matched.");
  if (e.source === "PAYMENT") throw badRequest("This line was created by a payment and is linked to it. Void the payment to undo it.");
  return db.$transaction(async (tx) => {
    const row = await tx.bankEntry.update({ where: { id: entryId }, data: { reconciled: false, matchedType: "", matchedId: "", reconciledAt: null } });
    await finAudit(tx, user, "bank_entry.unmatch", "BankEntry", entryId, `${e.matchedType} ${e.matchedId}`, { before: snap(e), after: snap(row) });
    return plain(row);
  });
}

