/** Pure helpers for bills, TDS, budgets and the payroll summary. No database. */
import { computeLine, supplyTypeOf } from "./gst";
import { D, r2, type Num } from "./money";

/** TDS on a bill: taxable value x rate %, rounded to 2 places half-up. */
export const tdsAmount = (taxable: Num, ratePct: Num) => r2(D(taxable).times(D(ratePct)).div(100)).toFixed(2);

/** Default GST on a bill from a rate: CGST+SGST when the vendor is in the company's state, IGST otherwise. Unknown states are treated as intra-state. */
export function billTax(taxable: Num, gstRate: Num, vendorState: string, companyState: string) {
  const supply = supplyTypeOf(companyState, vendorState || companyState);
  const l = computeLine({ description: "bill", quantity: 1, rate: taxable, gstRate }, 1, supply);
  return { supply, cgst: l.cgst, sgst: l.sgst, igst: l.igst, tax: l.tax, total: l.amount };
}

export type BillStatusKey = "APPROVED" | "PARTIALLY_PAID" | "PAID";
/** Status of an approved bill from what has been paid so far. TDS deducted counts as settled. */
export function billStatusFor(total: Num, tds: Num, paid: Num): BillStatusKey {
  const settled = D(paid).plus(D(tds));
  if (settled.gte(D(total))) return "PAID";
  return D(paid).gt(0) ? "PARTIALLY_PAID" : "APPROVED";
}
export const billOutstanding = (total: Num, tds: Num, paid: Num) => r2(D(total).minus(D(tds)).minus(D(paid))).toFixed(2);

export type BudgetState = "OK" | "WARNING" | "OVER";
export function budgetMath(planned: Num, actual: Num) {
  const p = D(planned), a = D(actual);
  const utilisation = p.isZero() ? (a.gt(0) ? 999 : 0) : a.div(p).times(100).toDecimalPlaces(1).toNumber();
  const status: BudgetState = p.isZero() ? (a.gt(0) ? "OVER" : "OK") : a.gt(p) ? "OVER" : utilisation >= 80 ? "WARNING" : "OK";
  return { variance: r2(p.minus(a)).toFixed(2), utilisation, status };
}

export type PayrollGroup = { name: string; headcount: number; gross: number; deductions: number; net: number };
export type PayrollRow = PayrollGroup & { hidden?: boolean };
/**
 * Small-group suppression: a department with fewer than `min` people is merged into "Other (small teams)", and if that merged group
 * is still under `min` its figures are hidden. No single person's pay can then be worked out from the totals.
 */
export function suppressSmallGroups(groups: PayrollGroup[], min = 3): PayrollRow[] {
  const big = groups.filter((g) => g.headcount >= min);
  const small = groups.filter((g) => g.headcount < min);
  const out: PayrollRow[] = [...big].sort((a, b) => b.gross - a.gross);
  if (small.length) {
    const merged = small.reduce((a, g) => ({ name: "Other (small teams)", headcount: a.headcount + g.headcount, gross: r2(D(a.gross).plus(g.gross)).toNumber(), deductions: r2(D(a.deductions).plus(g.deductions)).toNumber(), net: r2(D(a.net).plus(g.net)).toNumber() }), { name: "Other (small teams)", headcount: 0, gross: 0, deductions: 0, net: 0 });
    out.push(merged.headcount >= min ? merged : { name: merged.name, headcount: merged.headcount, gross: 0, deductions: 0, net: 0, hidden: true });
  }
  return out;
}
