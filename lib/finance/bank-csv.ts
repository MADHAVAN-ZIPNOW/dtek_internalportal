/** Bank statement CSV parsing and reconciliation matching. Pure functions (no database, no browser), decimal-safe. */
import { D, eq, r2 } from "./money";

export const MAX_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_CSV_ROWS = 5000;

/** Splits CSV text into rows of cells. Handles quoted fields, doubled quotes, embedded commas/newlines, CRLF, and , ; or tab delimiters. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const delim = [",", ";", "\t"].map((d) => ({ d, n: firstLine.split(d).length })).sort((a, b) => b.n - a.n)[0]!.d;
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!;
    if (quoted) {
      if (c === '"') { if (clean[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows.map((r) => r.map((x) => x.trim()));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy, dd/mm/yy, yyyy-mm-dd, "04 Dec 2026". Returns "yyyy-mm-dd" or null. Day-first, as Indian statements are. */
export function parseStatementDate(v: string): string | null {
  const s = v.trim();
  let y: number, m: number, d: number;
  let x = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (x) { y = +x[1]!; m = +x[2]!; d = +x[3]!; }
  else if ((x = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s))) { d = +x[1]!; m = +x[2]!; y = +x[3]!; if (x[3]!.length === 2) y += 2000; }
  else if ((x = /^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -,]*(\d{2,4})/.exec(s))) { d = +x[1]!; m = MONTHS.indexOf(x[2]!.toLowerCase()) + 1; y = +x[3]!; if (x[3]!.length === 2) y += 2000; }
  else return null;
  if (!m || m < 1 || m > 12 || d < 1 || y < 1990 || y > 2100) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "1,23,456.78", "₹ 1,000", "(500.00)", "500 Dr", "500 Cr" -> a plain decimal string (negative for brackets / Dr when `drNegative`). null when not a number. */
export function parseStatementAmount(v: string): string | null {
  let s = v.trim();
  if (!s) return "0";
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  const dr = /\bdr\.?$/i.test(s), cr = /\bcr\.?$/i.test(s);
  s = s.replace(/\b(dr|cr)\.?$/i, "").replace(/[₹$€£,\s]/g, "").replace(/^(INR|Rs\.?)/i, "");
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); }
  if (!/^\d*\.?\d+$/.test(s)) return null;
  const d = D(s);
  const signed = neg || dr ? d.negated() : d;
  void cr;
  return r2(signed).toFixed(2);
}

export type StatementRow = { line: number; date: string; description: string; reference: string; amount: string; error?: string; duplicate?: boolean };
export type StatementParse = { rows: StatementRow[]; headerError?: string; truncated?: boolean };

/** Column lookup: exact for short names (so "cr" never matches "description"), "contains" for longer ones. */
const find = (header: string[], names: string[]) => header.findIndex((h) => names.some((n) => h === n || (n.length > 3 && h.includes(n))));

/** Reads a bank statement. Money in is positive, money out is negative. Rows with problems are returned with an `error` so they can be shown, and are never imported. */
export function parseStatement(text: string): StatementParse {
  if (new TextEncoder().encode(text).length > MAX_CSV_BYTES) return { rows: [], headerError: "The file is larger than 2 MB." };
  const all = parseCsv(text);
  if (all.length < 2) return { rows: [], headerError: "The file has no data rows." };
  const header = all[0]!.map((h) => h.toLowerCase().replace(/[^a-z ]/g, "").trim());
  const iDate = find(header, ["transaction date", "txn date", "value date", "date"]);
  const iDesc = find(header, ["description", "narration", "particulars", "details", "remarks"]);
  const iRef = find(header, ["reference", "ref no", "chq", "cheque", "utr", "ref"]);
  const iDebit = find(header, ["debit", "withdrawal", "paid out", "dr"]);
  const iCredit = find(header, ["credit", "deposit", "paid in", "cr"]);
  const iAmount = header.findIndex((h) => h === "amount" || h === "amount inr");
  if (iDate < 0 || iDesc < 0) return { rows: [], headerError: "Could not find the Date and Description columns in the first row." };
  if (iAmount < 0 && iDebit < 0 && iCredit < 0) return { rows: [], headerError: "Could not find Debit / Credit columns or an Amount column." };

  const body = all.slice(1);
  const truncated = body.length > MAX_CSV_ROWS;
  const rows: StatementRow[] = body.slice(0, MAX_CSV_ROWS).map((c, i) => {
    const line = i + 2;
    const date = parseStatementDate(c[iDate] ?? "");
    const description = (c[iDesc] ?? "").slice(0, 300);
    const reference = iRef >= 0 ? (c[iRef] ?? "").slice(0, 100) : "";
    let amount: string | null = "0.00", error: string | undefined;
    if (iDebit >= 0 || iCredit >= 0) {
      const dr = parseStatementAmount(iDebit >= 0 ? c[iDebit] ?? "" : ""), cr = parseStatementAmount(iCredit >= 0 ? c[iCredit] ?? "" : "");
      if (dr === null || cr === null) amount = null;
      else amount = r2(D(cr).minus(D(dr).abs())).toFixed(2);
    } else amount = parseStatementAmount(c[iAmount] ?? "");
    if (!date) error = "Date is not valid (use dd/mm/yyyy or yyyy-mm-dd)";
    else if (!description) error = "Description is empty";
    else if (amount === null) error = "Amount is not a number";
    else if (D(amount).isZero()) error = "Amount is zero";
    return { line, date: date ?? "", description, reference, amount: amount ?? "0.00", error };
  });
  return { rows, truncated };
}

/** The identity of a statement line, used to skip lines that were imported before. */
export const dedupeKey = (date: string, amount: string, reference: string) => `${date}|${r2(amount).toFixed(2)}|${reference.trim().toLowerCase()}`;

export type MatchCandidate = { type: "PAYMENT" | "EXPENSE" | "BILL"; id: string; date: string; amount: string; label: string };
/** Candidates for one statement line: same amount (+-0.01) and within `days` of the line's date. Money out matches outgoing, money in matches incoming. */
export function matchCandidates(entry: { date: string; amount: string }, pool: (MatchCandidate & { signed: string })[], days = 5): MatchCandidate[] {
  const t = new Date(entry.date).getTime();
  return pool
    .filter((c) => eq(c.signed, entry.amount) && Math.abs(new Date(c.date).getTime() - t) <= days * 864e5)
    .sort((a, b) => Math.abs(new Date(a.date).getTime() - t) - Math.abs(new Date(b.date).getTime() - t))
    .map(({ signed: _s, ...rest }) => { void _s; return rest; });
}
