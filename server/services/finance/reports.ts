/**
 * Read-side data for the Finance dashboard and reports: shared loaders (only non-voided, non-draft rows are ever counted) and the financial reports.
 * All arithmetic is decimal-safe; numbers are only produced at the very end for display.
 */
import type { InvoiceStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { badRequest } from "@/lib/api";
import { D, Decimal, num, r2, sum, type Num } from "@/lib/finance/money";
import { fyOf, fyRange, periodOf, periodRange } from "@/lib/finance/india";
import {
  AGEING_COLUMNS, ageingByParty, cashFlowByMonth, gstTotals, groupSum, monthsBetween, bucketByMonth,
  type Report, type ReportRow,
} from "@/lib/finance/reports-math";

/* ------------------------------------------------------------------ date range from the query string */

export type Range = { fy: string; from: Date; to: Date; period?: string };
const ymd = (v: string, end: boolean) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw badRequest("Dates must look like 2026-04-01.");
  const d = new Date(`${v}T00:00:00`);
  if (Number.isNaN(d.getTime())) throw badRequest("Enter a valid date.");
  if (end) d.setHours(23, 59, 59, 999);
  return d;
};
/** ?period=2026-11  or  ?from=&to=  or  ?fy=2026-27 (default: the current financial year). */
export function parseRange(q: URLSearchParams): Range {
  const fyRaw = q.get("fy") ?? "";
  const fy = /^\d{4}-\d{2}$/.test(fyRaw) ? fyRaw : fyOf(new Date());
  const period = q.get("period") ?? "";
  if (period) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw badRequest("Period must look like 2026-11.");
    const r = periodRange(period);
    return { fy: fyOf(r.from), from: r.from, to: r.to, period };
  }
  const f = q.get("from"), t = q.get("to");
  if (f || t) {
    const base = fyRange(fy);
    const from = f ? ymd(f, false) : base.from, to = t ? ymd(t, true) : base.to;
    if (from > to) throw badRequest("The start date is after the end date.");
    return { fy: fyOf(from), from, to };
  }
  return { fy, ...fyRange(fy) };
}
export const rangeLabel = (r: Range) => r.period ?? `${r.from.toISOString().slice(0, 10)} to ${r.to.toISOString().slice(0, 10)}`;
/** A GST period (YYYY-MM) for the GST screens: the one asked for, otherwise the current month. */
export function parsePeriod(q: URLSearchParams) {
  const p = q.get("period") ?? periodOf(new Date());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p)) throw badRequest("Period must look like 2026-11.");
  return { period: p, ...periodRange(p) };
}

/* ------------------------------------------------------------------ shared loaders */

/** Invoices that count as revenue: issued, not cancelled, not voided. */
export const ISSUED = { status: { notIn: ["DRAFT", "CANCELLED"] as InvoiceStatus[] }, voidedAt: null } satisfies Prisma.InvoiceWhereInput;
export const OPEN_INVOICE = { status: { in: ["SENT", "VIEWED", "PARTIALLY_PAID"] as InvoiceStatus[] }, voidedAt: null } satisfies Prisma.InvoiceWhereInput;
export const OPEN_BILL = { status: { notIn: ["DRAFT", "VOID", "PAID"] as ("DRAFT" | "VOID" | "PAID")[] }, voidedAt: null } satisfies Prisma.BillWhereInput;

/** value x exchange rate, rounded: the amount in rupees (rate 0 or 1 leaves the value as it is). */
export const inrOf = (v: Num, rate: Num) => { const x = D(rate); return r2(D(v).times(x.isZero() ? 1 : x)); };
const jget = (j: unknown, key: string): string => (j && typeof j === "object" && key in j ? String((j as Record<string, unknown>)[key] ?? "") : "");
export const clampPos = (d: Decimal) => (d.isNegative() ? new Decimal(0) : d);

export async function loadOpenInvoices() {
  const rows = await db.invoice.findMany({
    where: OPEN_INVOICE, orderBy: { dueDate: "asc" },
    select: { id: true, number: true, dueDate: true, invoiceDate: true, totalInr: true, amountPaid: true, exchangeRate: true, currency: true, customer: { select: { name: true } }, billTo: true },
  });
  return rows.map((r) => ({
    id: r.id, number: r.number ?? "", due: r.dueDate, date: r.invoiceDate,
    party: r.customer?.name || jget(r.billTo, "name") || "Unknown customer",
    outstanding: clampPos(r.totalInr.minus(inrOf(r.amountPaid, r.exchangeRate))),
  })).filter((r) => r.outstanding.gt(0));
}

export async function loadOpenBills() {
  const rows = await db.bill.findMany({
    where: OPEN_BILL, orderBy: { dueDate: "asc" },
    select: { id: true, number: true, dueDate: true, total: true, tdsAmount: true, amountPaid: true, status: true, departmentId: true, vendor: { select: { name: true } } },
  });
  return rows.map((r) => ({
    id: r.id, number: r.number, due: r.dueDate, party: r.vendor.name, status: r.status,
    outstanding: clampPos(r.total.minus(r.tdsAmount).minus(r.amountPaid)),
  })).filter((r) => r.outstanding.gt(0));
}

/** Revenue lines: the taxable value of issued invoices in a date range, in rupees. */
export async function loadRevenue(from: Date, to: Date) {
  const rows = await db.invoice.findMany({
    where: { ...ISSUED, invoiceDate: { gte: from, lte: to } },
    select: { invoiceDate: true, taxableValue: true, exchangeRate: true, customer: { select: { name: true } }, billTo: true },
  });
  return rows.map((r) => ({ date: r.invoiceDate, amount: inrOf(r.taxableValue, r.exchangeRate), party: r.customer?.name || jget(r.billTo, "name") || "Unknown customer" }));
}

export type CostItem = { date: Date; amount: Decimal; category: string; departmentId: string | null; project: string; source: "EXPENSE" | "BILL" | "PAYROLL" };
/**
 * Everything the company spent in a range, before GST: approved or paid expense claims (amount minus claimable GST), non-void bills (taxable value),
 * and payroll (gross pay from payslips, as totals only). Payroll can be left out (budgets and "monthly expenses" use claims and bills only).
 */
export async function loadCosts(from: Date, to: Date, opts: { payroll?: boolean } = {}): Promise<CostItem[]> {
  const [exp, bills] = await Promise.all([
    db.expense.findMany({ where: { status: { in: ["APPROVED", "PAID"] }, voidedAt: null, expenseDate: { gte: from, lte: to } }, select: { expenseDate: true, amount: true, gstAmount: true, category: true, departmentId: true, project: true } }),
    db.bill.findMany({ where: { status: { notIn: ["DRAFT", "VOID"] }, voidedAt: null, billDate: { gte: from, lte: to } }, select: { billDate: true, taxable: true, category: true, departmentId: true, project: true } }),
  ]);
  const out: CostItem[] = [
    ...exp.map((e) => ({ date: e.expenseDate, amount: clampPos(e.amount.minus(e.gstAmount)), category: e.category, departmentId: e.departmentId, project: e.project, source: "EXPENSE" as const })),
    ...bills.map((b) => ({ date: b.billDate, amount: b.taxable, category: b.category, departmentId: b.departmentId, project: b.project, source: "BILL" as const })),
  ];
  if (opts.payroll !== false) {
    const months = monthsBetween(from, to).map((m) => ({ year: Number(m.key.slice(0, 4)), month: Number(m.key.slice(5)) }));
    if (months.length) {
      const slips = await db.payslip.findMany({
        where: { OR: months.map((m) => ({ year: m.year, month: m.month })) },
        select: { year: true, month: true, basic: true, hra: true, allowances: true, bonus: true, user: { select: { profile: { select: { departmentId: true } } } } },
      });
      for (const s of slips) out.push({ date: new Date(s.year, s.month - 1, 15), amount: sum([s.basic, s.hra, s.allowances, s.bonus]), category: "Payroll", departmentId: s.user.profile?.departmentId ?? null, project: "", source: "PAYROLL" });
    }
  }
  return out;
}
export async function departmentNames() {
  return new Map((await db.department.findMany({ select: { id: true, name: true } })).map((d) => [d.id, d.name]));
}

/** Cash movements: posted payments plus bank-book lines that are NOT already a payment (a payment's own bank line, or a line matched to one, would count twice). */
export async function loadCashMovements(from: Date | null, to: Date | null) {
  const range = () => ({ ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) }) as Record<string, Date>;
  const [pays, bank] = await Promise.all([
    db.payment.findMany({ where: { status: "POSTED", voidedAt: null, paidOn: range() }, select: { direction: true, amount: true, paidOn: true, invoice: { select: { exchangeRate: true } } } }),
    db.bankEntry.findMany({ where: { voidedAt: null, source: { not: "PAYMENT" }, matchedType: "", entryDate: range() }, select: { amount: true, entryDate: true } }),
  ]);
  const inflow = [
    ...pays.filter((p) => p.direction === "IN").map((p) => ({ date: p.paidOn, amount: inrOf(p.amount, p.invoice?.exchangeRate ?? 1) })),
    ...bank.filter((b) => b.amount.gt(0)).map((b) => ({ date: b.entryDate, amount: b.amount })),
  ];
  const outflow = [
    ...pays.filter((p) => p.direction === "OUT").map((p) => ({ date: p.paidOn, amount: p.amount })),
    ...bank.filter((b) => b.amount.lt(0)).map((b) => ({ date: b.entryDate, amount: b.amount.abs() })),
  ];
  return { inflow, outflow };
}
/** Cash at the start of `from`: opening balances of every account plus every movement before that day. */
export async function openingCash(from: Date) {
  const [accounts, before] = await Promise.all([db.bankAccount.aggregate({ _sum: { openingBalance: true } }), loadCashMovements(null, new Date(from.getTime() - 1))]);
  return D(accounts._sum.openingBalance).plus(sum(before.inflow.map((x) => x.amount))).minus(sum(before.outflow.map((x) => x.amount)));
}

/** The GST (and TDS) rows of the books for a date range, voided documents excluded. */
export async function loadLedger(from: Date, to: Date, kinds?: ("OUTPUT" | "INPUT" | "TDS_DEDUCTED" | "TDS_RECEIVABLE")[]) {
  return db.taxLedgerEntry.findMany({ where: { entryDate: { gte: from, lte: to }, voidedAt: null, ...(kinds ? { kind: { in: kinds } } : {}) }, orderBy: [{ entryDate: "asc" }, { createdAt: "asc" }] });
}

/* ------------------------------------------------------------------ report building blocks */

const money = (d: Num) => num(d);
const pct = (a: Num, b: Num) => (D(b).isZero() ? 0 : D(a).div(D(b)).times(100).toDecimalPlaces(1).toNumber());
const mc = (key: string, label: string) => ({ key, label, kind: "money" as const });
const tc = (key: string, label: string) => ({ key, label, kind: "text" as const });

/* ------------------------------------------------------------------ P&L */

async function pnl(r: Range): Promise<Report> {
  const [revenue, costs] = await Promise.all([loadRevenue(r.from, r.to), loadCosts(r.from, r.to)]);
  const months = monthsBetween(r.from, r.to);
  const rev = bucketByMonth(revenue, months), exp = bucketByMonth(costs.map((c) => ({ date: c.date, amount: c.amount })), months);
  const revTotal = sum(revenue.map((x) => x.amount)), expTotal = sum(costs.map((x) => x.amount));
  const net = revTotal.minus(expTotal);
  const byCat = groupSum(costs, (c) => c.category || "Uncategorised", (c) => c.amount);
  return {
    id: "pnl", title: "Profit & loss", subtitle: rangeLabel(r),
    note: "Revenue is the taxable value of issued invoices (before GST). Expenses are approved or paid claims (before claimable GST), bills (taxable value) and payroll gross pay. Accrual view: dated by invoice, bill and claim date.",
    sections: [
      { title: "Summary", columns: [tc("item", "Item"), mc("amount", "Amount")], rows: [{ item: "Revenue", amount: money(revTotal) }, { item: "Expenses", amount: money(expTotal) }, { item: "Net profit", amount: money(net) }, { item: "Net margin (%)", amount: pct(net, revTotal) }] },
      {
        title: "By month", columns: [tc("month", "Month"), mc("revenue", "Revenue"), mc("expenses", "Expenses"), mc("net", "Net profit")],
        rows: months.map((m) => ({ month: m.label, revenue: money(rev[m.key]!), expenses: money(exp[m.key]!), net: money(rev[m.key]!.minus(exp[m.key]!)) })),
        totals: { month: "Total", revenue: money(revTotal), expenses: money(expTotal), net: money(net) },
      },
      {
        title: "Expenses by category", columns: [tc("category", "Category"), mc("amount", "Amount"), { key: "share", label: "Share (%)", kind: "number" }],
        rows: byCat.map((c) => ({ category: c.name, amount: money(c.value), share: pct(c.value, expTotal) })), totals: { category: "Total", amount: money(expTotal), share: expTotal.isZero() ? 0 : 100 },
      },
    ],
  };
}

/* ------------------------------------------------------------------ balance sheet (summary) */

async function balanceSheet(): Promise<Report> {
  const today = new Date();
  const period = periodOf(today);
  const prev = periodOf(new Date(today.getFullYear(), today.getMonth() - 1, 1));
  const [accounts, sums, openInv, openBills, claims, ledger, tds] = await Promise.all([
    db.bankAccount.findMany({ where: { active: true }, select: { id: true, name: true, kind: true, openingBalance: true }, orderBy: { name: "asc" } }),
    db.bankEntry.groupBy({ by: ["accountId"], where: { voidedAt: null }, _sum: { amount: true } }),
    loadOpenInvoices(), loadOpenBills(),
    db.expense.aggregate({ where: { status: "APPROVED", voidedAt: null }, _sum: { amount: true } }),
    db.taxLedgerEntry.findMany({ where: { period, voidedAt: null, kind: { in: ["OUTPUT", "INPUT"] } }, select: { kind: true, head: true, amount: true } }),
    db.taxLedgerEntry.aggregate({ where: { period: { in: [period, prev] }, voidedAt: null, kind: "TDS_DEDUCTED" }, _sum: { amount: true } }),
  ]);
  const moved = new Map(sums.map((s) => [s.accountId, D(s._sum.amount)]));
  const cashRows = accounts.map((a) => ({ item: `${a.kind === "CASH" ? "Cash" : "Bank"}: ${a.name}`, amount: money(a.openingBalance.plus(moved.get(a.id) ?? 0)) }));
  const cash = sum(accounts.map((a) => a.openingBalance.plus(moved.get(a.id) ?? 0)));
  const recv = sum(openInv.map((i) => i.outstanding)), pay = sum(openBills.map((b) => b.outstanding));
  const net = (() => { const t = gstTotals(ledger); return t.outputTotal.minus(t.inputTotal); })();
  const itc = net.isNegative() ? net.abs() : new Decimal(0), gstDue = net.isNegative() ? new Decimal(0) : net;
  const claimsDue = D(claims._sum.amount), tdsDue = D(tds._sum.amount);
  const assets = cash.plus(recv).plus(itc), liabilities = pay.plus(claimsDue).plus(gstDue).plus(tdsDue);
  return {
    id: "balance-sheet", title: "Balance sheet (summary)", subtitle: `Position as at ${today.toISOString().slice(0, 10)}`,
    note: "A management summary, not a statutory balance sheet: no fixed assets, share capital or depreciation. GST is for the current month before any payment already made; TDS is the last two months deducted. Equity is the balancing figure.",
    sections: [
      { title: "Assets", columns: [tc("item", "Item"), mc("amount", "Amount")], rows: [...cashRows, { item: "Receivables (open invoices)", amount: money(recv) }, { item: "Input tax credit carried (this month)", amount: money(itc) }], totals: { item: "Total assets", amount: money(assets) } },
      { title: "Liabilities", columns: [tc("item", "Item"), mc("amount", "Amount")], rows: [{ item: "Payables (open bills, net of TDS)", amount: money(pay) }, { item: "Employee claims approved, not yet paid", amount: money(claimsDue) }, { item: "GST payable (this month)", amount: money(gstDue) }, { item: "TDS payable (last two months)", amount: money(tdsDue) }], totals: { item: "Total liabilities", amount: money(liabilities) } },
      { title: "Equity", columns: [tc("item", "Item"), mc("amount", "Amount")], rows: [{ item: "Net assets (balancing figure)", amount: money(assets.minus(liabilities)) }] },
    ],
  };
}

/* ------------------------------------------------------------------ cash flow */

async function cashFlow(r: Range): Promise<Report> {
  const months = monthsBetween(r.from, r.to);
  const [mv, opening] = await Promise.all([loadCashMovements(r.from, r.to), openingCash(r.from)]);
  const rows = cashFlowByMonth(mv.inflow, mv.outflow, months, opening);
  const inTotal = sum(rows.map((x) => x.inflow)), outTotal = sum(rows.map((x) => x.outflow));
  const closing = rows.length ? rows[rows.length - 1]!.closing : opening;
  return {
    id: "cash-flow", title: "Cash flow", subtitle: rangeLabel(r),
    note: "Money in and out from posted payments plus bank-book lines that are not already a payment. Pending or rejected payments are not counted.",
    sections: [
      { title: "Summary", columns: [tc("item", "Item"), mc("amount", "Amount")], rows: [{ item: "Opening cash", amount: money(opening) }, { item: "Money in", amount: money(inTotal) }, { item: "Money out", amount: money(outTotal) }, { item: "Closing cash", amount: money(closing) }] },
      {
        title: "By month", columns: [tc("month", "Month"), mc("inflow", "Money in"), mc("outflow", "Money out"), mc("net", "Net"), mc("closing", "Closing cash")],
        rows: rows.map((m) => ({ month: m.label, inflow: money(m.inflow), outflow: money(m.outflow), net: money(m.net), closing: money(m.closing) })),
        totals: { month: "Total", inflow: money(inTotal), outflow: money(outTotal), net: money(inTotal.minus(outTotal)), closing: money(closing) },
      },
    ],
  };
}

/* ------------------------------------------------------------------ ageing */

function ageingReport(id: string, title: string, partyLabel: string, items: { party: string; due: Date; outstanding: Decimal }[]): Report {
  const t = ageingByParty(items, new Date());
  const cols = [tc("party", partyLabel), ...AGEING_COLUMNS.map((c) => mc(c, c === "Not due" ? "Not due" : `${c} days overdue`)), mc("total", "Total")];
  return {
    id, title, subtitle: `As at ${new Date().toISOString().slice(0, 10)}`,
    note: "Buckets count days past the due date. Amounts not yet due are shown separately.",
    sections: [{
      columns: cols,
      rows: t.rows.map((r) => ({ party: r.party, ...Object.fromEntries(AGEING_COLUMNS.map((c) => [c, money(r.cols[c])])), total: money(r.total) }) as ReportRow),
      totals: { party: "Total", ...Object.fromEntries(AGEING_COLUMNS.map((c) => [c, money(t.totals[c])])), total: money(t.grandTotal) } as ReportRow,
    }],
  };
}

/* ------------------------------------------------------------------ GST summary */

async function gstSummary(r: Range): Promise<Report> {
  const rows = await loadLedger(r.from, r.to, ["OUTPUT", "INPUT"]);
  const months = monthsBetween(r.from, r.to);
  const per = months.map((m) => { const t = gstTotals(rows.filter((x) => x.period === m.key)); return { m, t, net: t.outputTotal.minus(t.inputTotal) }; });
  const all = gstTotals(rows);
  return {
    id: "gst-summary", title: "GST summary", subtitle: rangeLabel(r),
    note: "Output tax from issued invoices, input tax credit from bills and claims. Preparation data only. Verify before filing on the GST portal.",
    sections: [{
      columns: [tc("month", "Month"), mc("outCgst", "Output CGST"), mc("outSgst", "Output SGST"), mc("outIgst", "Output IGST"), mc("inCgst", "Input CGST"), mc("inSgst", "Input SGST"), mc("inIgst", "Input IGST"), mc("net", "Net payable")],
      rows: per.map(({ m, t, net }) => ({ month: m.label, outCgst: money(t.output.cgst), outSgst: money(t.output.sgst), outIgst: money(t.output.igst), inCgst: money(t.input.cgst), inSgst: money(t.input.sgst), inIgst: money(t.input.igst), net: money(net) })),
      totals: { month: "Total", outCgst: money(all.output.cgst), outSgst: money(all.output.sgst), outIgst: money(all.output.igst), inCgst: money(all.input.cgst), inSgst: money(all.input.sgst), inIgst: money(all.input.igst), net: money(all.outputTotal.minus(all.inputTotal)) },
    }],
  };
}

/* ------------------------------------------------------------------ entry point for the non-GST-return reports */

export const FINANCIAL_REPORT_IDS = ["pnl", "balance-sheet", "cash-flow", "receivables-ageing", "payables-ageing", "gst-summary"] as const;
export async function runReport(id: string, r: Range): Promise<Report> {
  switch (id) {
    case "pnl": return pnl(r);
    case "balance-sheet": return balanceSheet();
    case "cash-flow": return cashFlow(r);
    case "receivables-ageing": return ageingReport(id, "Receivables ageing", "Customer", (await loadOpenInvoices()).map((i) => ({ party: i.party, due: i.due, outstanding: i.outstanding })));
    case "payables-ageing": return ageingReport(id, "Payables ageing", "Vendor", (await loadOpenBills()).map((b) => ({ party: b.party, due: b.due, outstanding: b.outstanding })));
    case "gst-summary": return gstSummary(r);
    default: throw badRequest("Unknown report.");
  }
}
