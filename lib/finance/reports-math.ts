/** Pure logic behind the Finance dashboard, reports and GST preparation. No database, decimal-safe, fully unit-tested. */
import { D, Decimal, r2, sum, type Num } from "./money";
import { ageingBucket, AGEING_BUCKETS } from "./india";

/* ------------------------------------------------------------------ report shape shared by the API, the exports and the UI */

export type ColumnKind = "text" | "money" | "number" | "date";
export type ReportColumn = { key: string; label: string; kind?: ColumnKind };
export type ReportRow = Record<string, string | number | null>;
export type ReportSection = { title?: string; columns: ReportColumn[]; rows: ReportRow[]; totals?: ReportRow };
export type Report = { id: string; title: string; subtitle?: string; note?: string; sections: ReportSection[] };

/* ------------------------------------------------------------------ months of a financial year */

export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-04" for any date. */
export const monthKey = (d: Date | string) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`; };
/** The 12 months of a financial year, April first: [{ key: "2026-04", label: "Apr" } ... { key: "2027-03", label: "Mar" }]. */
export function fyMonths(fy: string) {
  const start = Number(fy.slice(0, 4));
  return Array.from({ length: 12 }, (_, i) => {
    const m = (3 + i) % 12;
    const y = start + (3 + i >= 12 ? 1 : 0);
    return { key: `${y}-${String(m + 1).padStart(2, "0")}`, label: MONTH_NAMES[m]! };
  });
}
/** Every month between two dates (inclusive), for a custom report range. */
export function monthsBetween(from: Date, to: Date) {
  const out: { key: string; label: string }[] = [];
  const cur = new Date(from.getFullYear(), from.getMonth(), 1);
  const end = new Date(to.getFullYear(), to.getMonth(), 1);
  while (cur <= end && out.length < 60) {
    out.push({ key: monthKey(cur), label: `${MONTH_NAMES[cur.getMonth()]} ${String(cur.getFullYear()).slice(2)}` });
    cur.setMonth(cur.getMonth() + 1);
  }
  return out;
}

/** Sum amounts into month buckets. Items outside `months` are ignored. Returns { "2026-04": Decimal }. */
export function bucketByMonth(items: { date: Date | string; amount: Num }[], months: { key: string }[]) {
  const out: Record<string, Decimal> = Object.fromEntries(months.map((m) => [m.key, new Decimal(0)]));
  for (const it of items) { const k = monthKey(it.date); if (k in out) out[k] = out[k]!.plus(D(it.amount)); }
  return out;
}

/** Sum amounts by a label ("category", "department" ...), largest first. */
export function groupSum<T>(items: T[], label: (t: T) => string, amount: (t: T) => Num) {
  const m = new Map<string, Decimal>();
  for (const it of items) m.set(label(it), (m.get(label(it)) ?? new Decimal(0)).plus(D(amount(it))));
  return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value.comparedTo(a.value));
}

/* ------------------------------------------------------------------ ageing */

export const AGEING_COLUMNS = ["Not due", ...AGEING_BUCKETS] as const;
export type AgeingColumn = (typeof AGEING_COLUMNS)[number];
const DAY = 86_400_000;
const midnight = (d: Date | string) => { const x = new Date(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
/** Whole days past the due date (0 if not yet due or due today). */
export const daysOverdue = (due: Date | string, today: Date) => Math.max(0, Math.round((midnight(today) - midnight(due)) / DAY));
/** Not yet due goes in "Not due", otherwise the 0-30 / 31-60 / 61-90 / 90+ bucket by days past due. */
export function ageingColumn(due: Date | string, today: Date): AgeingColumn {
  return midnight(due) >= midnight(today) ? "Not due" : ageingBucket(daysOverdue(due, today));
}

/** Outstanding amounts to a table of party x bucket. Rows with nothing outstanding are dropped. Largest balance first. */
export function ageingByParty(items: { party: string; due: Date | string; outstanding: Num }[], today: Date) {
  const m = new Map<string, Record<AgeingColumn, Decimal>>();
  for (const it of items) {
    const amt = D(it.outstanding);
    if (amt.lte(0)) continue;
    const row = m.get(it.party) ?? (Object.fromEntries(AGEING_COLUMNS.map((c) => [c, new Decimal(0)])) as Record<AgeingColumn, Decimal>);
    const col = ageingColumn(it.due, today);
    row[col] = row[col].plus(amt);
    m.set(it.party, row);
  }
  const rows = [...m.entries()].map(([party, cols]) => ({ party, cols, total: sum(Object.values(cols)) })).sort((a, b) => b.total.comparedTo(a.total));
  const totals = Object.fromEntries(AGEING_COLUMNS.map((c) => [c, sum(rows.map((r) => r.cols[c]))])) as Record<AgeingColumn, Decimal>;
  return { rows, totals, grandTotal: sum(rows.map((r) => r.total)) };
}
/** Just the totals per bucket, for the dashboard chart. */
export const ageingTotals = (items: { due: Date | string; outstanding: Num }[], today: Date) =>
  ageingByParty(items.map((i) => ({ ...i, party: "all" })), today).totals;

/* ------------------------------------------------------------------ GST: ITC utilisation and 3B */

export type Heads = { igst: Num; cgst: Num; sgst: Num };
export type HeadKey = "igst" | "cgst" | "sgst";
const HEADS: HeadKey[] = ["igst", "cgst", "sgst"];
export type ItcResult = {
  /** For each liability head: how much of it each credit paid, and the cash left to pay. */
  paid: Record<HeadKey, Record<HeadKey, Decimal> & { cash: Decimal }>;
  remainingCredit: Record<HeadKey, Decimal>;
  cashTotal: Decimal;
};

/**
 * Section 49(5) order of using input tax credit against output tax:
 *  - IGST credit first: against IGST, then CGST, then SGST liability
 *  - then CGST credit: against CGST, then IGST liability
 *  - then SGST credit: against SGST, then IGST liability (CGST and SGST credit never pay each other's tax)
 * Whatever liability is left is paid in cash; whatever credit is left carries forward.
 */
export function utiliseItc(output: Heads, input: Heads): ItcResult {
  const liab: Record<HeadKey, Decimal> = { igst: D(output.igst), cgst: D(output.cgst), sgst: D(output.sgst) };
  const credit: Record<HeadKey, Decimal> = { igst: D(input.igst), cgst: D(input.cgst), sgst: D(input.sgst) };
  const paid = Object.fromEntries(HEADS.map((l) => [l, { igst: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0), cash: new Decimal(0) }])) as ItcResult["paid"];
  const applyCredit = (l: HeadKey, c: HeadKey) => {
    const amt = Decimal.min(liab[l], credit[c]);
    if (amt.lte(0)) return;
    liab[l] = liab[l].minus(amt); credit[c] = credit[c].minus(amt); paid[l][c] = paid[l][c].plus(amt);
  };
  for (const l of ["igst", "cgst", "sgst"] as const) applyCredit(l, "igst");
  for (const l of ["cgst", "igst"] as const) applyCredit(l, "cgst");
  for (const l of ["sgst", "igst"] as const) applyCredit(l, "sgst");
  for (const l of HEADS) paid[l].cash = liab[l];
  return { paid, remainingCredit: credit, cashTotal: sum(HEADS.map((l) => liab[l])) };
}

export type LedgerRow = { kind: "OUTPUT" | "INPUT" | "TDS_DEDUCTED" | "TDS_RECEIVABLE"; head: string; amount: Num };
/** Output / input totals per GST head (TDS rows are ignored). */
export function gstTotals(rows: LedgerRow[]) {
  const out = { igst: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0) };
  const inp = { igst: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0) };
  for (const r of rows) {
    const h = r.head.toLowerCase() as HeadKey;
    if (!HEADS.includes(h)) continue;
    if (r.kind === "OUTPUT") out[h] = out[h].plus(D(r.amount));
    else if (r.kind === "INPUT") inp[h] = inp[h].plus(D(r.amount));
  }
  return { output: out, input: inp, outputTotal: sum(Object.values(out)), inputTotal: sum(Object.values(inp)) };
}
/** GST payable = output tax minus input tax credit (can be negative: credit to carry forward). */
export const gstPayable = (rows: LedgerRow[]) => { const t = gstTotals(rows); return t.outputTotal.minus(t.inputTotal); };

/* ------------------------------------------------------------------ running balance, cash flow */

/** Adds a running total to a list in order. */
export function runningTotal<T>(items: T[], delta: (t: T) => Num, start: Num = 0) {
  let acc = D(start);
  return items.map((it) => { acc = acc.plus(D(delta(it))); return { item: it, running: acc }; });
}

/** Monthly inflow / outflow / closing cash, starting from an opening balance. */
export function cashFlowByMonth(inflow: { date: Date | string; amount: Num }[], outflow: { date: Date | string; amount: Num }[], months: { key: string; label: string }[], opening: Num) {
  const inn = bucketByMonth(inflow, months), out = bucketByMonth(outflow, months);
  let cash = D(opening);
  return months.map((m) => {
    cash = cash.plus(inn[m.key]!).minus(out[m.key]!);
    return { key: m.key, label: m.label, inflow: inn[m.key]!, outflow: out[m.key]!, net: inn[m.key]!.minus(out[m.key]!), closing: cash };
  });
}

/* ------------------------------------------------------------------ export safety */

/** A spreadsheet treats a cell starting with = + - @ (or a tab / CR) as a formula. Prefix a quote so imported text can never run as one. */
export function csvSafe(v: unknown): string {
  const s = String(v ?? "");
  return /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
}

/* ------------------------------------------------------------------ the list of reports (used by the picker and the export route) */

export type ReportMeta = { id: string; title: string; description: string; filter: "range" | "period" | "today"; group: "Financial" | "GST" };
export const REPORT_LIST: ReportMeta[] = [
  { id: "pnl", title: "Profit & loss", description: "Revenue, expenses by category and net profit.", filter: "range", group: "Financial" },
  { id: "balance-sheet", title: "Balance sheet (summary)", description: "Cash, receivables, payables, GST and TDS, with equity as the balancing figure.", filter: "today", group: "Financial" },
  { id: "cash-flow", title: "Cash flow", description: "Money in and out by month, with opening and closing cash.", filter: "range", group: "Financial" },
  { id: "receivables-ageing", title: "Receivables ageing", description: "What customers owe, by how long it is overdue.", filter: "today", group: "Financial" },
  { id: "payables-ageing", title: "Payables ageing", description: "What we owe vendors, by how long it is overdue.", filter: "today", group: "Financial" },
  { id: "gst-summary", title: "GST summary", description: "Output tax, input tax credit and net payable by month.", filter: "range", group: "GST" },
  { id: "gst-ledger", title: "GST ledger and ITC utilisation", description: "CGST / SGST / IGST ledger for a month and how credit is used.", filter: "period", group: "GST" },
  { id: "hsn-summary", title: "HSN summary", description: "Outward supplies grouped by HSN / SAC and rate.", filter: "period", group: "GST" },
  { id: "gstr1", title: "GSTR-1 preparation", description: "B2B, B2C, exports, HSN and documents issued for the month.", filter: "period", group: "GST" },
  { id: "gstr3b", title: "GSTR-3B preparation", description: "Outward supplies, eligible ITC and net tax payable for the month.", filter: "period", group: "GST" },
  { id: "tds", title: "TDS tracking", description: "TDS deducted by section and party, and TDS receivable.", filter: "range", group: "GST" },
];
export const REPORT_IDS = REPORT_LIST.map((r) => r.id);

/* ------------------------------------------------------------------ audit before / after diff */

/** Nested value to flat "path: text" pairs, e.g. { a: { b: 1 } } -> { "a.b": "1" }. Depth is capped so a huge snapshot stays readable. */
export function flattenValue(v: unknown, prefix = "", out: Record<string, string> = {}, depth = 0): Record<string, string> {
  if (v === null || v === undefined) { if (prefix) out[prefix] = ""; return out; }
  if (typeof v !== "object" || depth >= 4) { out[prefix || "value"] = typeof v === "object" ? JSON.stringify(v) : String(v); return out; }
  const entries = Array.isArray(v) ? v.map((x, i) => [String(i), x] as const) : Object.entries(v as Record<string, unknown>);
  if (!entries.length && prefix) out[prefix] = "";
  for (const [k, x] of entries) flattenValue(x, prefix ? `${prefix}.${k}` : k, out, depth + 1);
  return out;
}
export type DiffRow = { field: string; before: string | null; after: string | null; changed: boolean };
/** Field by field: what it was and what it became. A field only on one side is shown as added or removed. */
export function diffValues(before: unknown, after: unknown): DiffRow[] {
  const b = before === undefined ? null : flattenValue(before), a = after === undefined ? null : flattenValue(after);
  const keys = [...new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})])].filter((k) => !/(^|\.)updatedAt$/.test(k));
  return keys.map((field) => {
    const x = b ? (field in b ? b[field]! : null) : null, y = a ? (field in a ? a[field]! : null) : null;
    return { field, before: x, after: y, changed: x !== y };
  }).sort((p, q) => Number(q.changed) - Number(p.changed));
}
