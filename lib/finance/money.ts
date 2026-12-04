/** Decimal-safe money helpers. Every rupee amount in the Finance module goes through these. No floating-point arithmetic on money, ever. */
import Decimal from "decimal.js";

// Banker's rounding is NOT used by GST: amounts round half up (away from zero on .5), to 2 places.
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export type Num = Decimal.Value;
export const D = (v: Num | null | undefined) => {
  if (v === null || v === undefined || v === "") return new Decimal(0);
  const d = new Decimal(typeof v === "object" && v !== null && "toString" in v ? v.toString() : (v as Decimal.Value));
  return d.isFinite() ? d : new Decimal(0);
};

/** Round to 2 places, half up. */
export const r2 = (v: Num) => D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
/** Round to a whole rupee, half up. */
export const r0 = (v: Num) => D(v).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
export const sum = (vals: Num[]) => vals.reduce<Decimal>((a, b) => a.plus(D(b)), new Decimal(0));
/** A plain number for JSON / charts. Only for display: never feed this back into arithmetic. */
export const num = (v: Num | null | undefined) => r2(D(v)).toNumber();
/** "123456.5" -> "123456.50" (a string that keeps exactly 2 decimals, for storage and CSV). */
export const fixed = (v: Num) => r2(v).toFixed(2);
export const eq = (a: Num, b: Num, tolerance: Num = "0.005") => D(a).minus(D(b)).abs().lte(D(tolerance));

/** Indian digit grouping: 1234567.5 -> "12,34,567.50". */
export function inr(v: Num, opts: { symbol?: boolean; decimals?: number } = {}): string {
  const d = r2(v);
  const dec = opts.decimals ?? 2;
  const neg = d.isNegative();
  const [int, frac = ""] = d.abs().toFixed(2).split(".");
  const last3 = int!.slice(-3);
  const rest = int!.slice(0, -3);
  const grouped = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3 : last3;
  const out = dec === 0 ? grouped : `${grouped}.${frac.padEnd(2, "0").slice(0, dec)}`;
  return `${neg ? "-" : ""}${opts.symbol === false ? "" : "₹"}${out}`;
}

/** Plain grouped number in the currency's own convention (Indian grouping for INR, thousands for the rest). */
export function formatMoney(v: Num, currency = "INR"): string {
  if (currency === "INR") return inr(v);
  const d = r2(v);
  const symbols: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", AED: "AED ", SGD: "S$", AUD: "A$", CAD: "C$", JPY: "¥" };
  const [int, frac] = d.abs().toFixed(2).split(".");
  return `${d.isNegative() ? "-" : ""}${symbols[currency] ?? currency + " "}${int!.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${frac}`;
}

export { Decimal };
