/** India-specific finance helpers: GST state codes, GSTIN / PAN validation, financial years, GST periods. Pure functions. */

export const STATES: { code: string; name: string }[] = [
  { code: "01", name: "Jammu & Kashmir" }, { code: "02", name: "Himachal Pradesh" }, { code: "03", name: "Punjab" }, { code: "04", name: "Chandigarh" },
  { code: "05", name: "Uttarakhand" }, { code: "06", name: "Haryana" }, { code: "07", name: "Delhi" }, { code: "08", name: "Rajasthan" },
  { code: "09", name: "Uttar Pradesh" }, { code: "10", name: "Bihar" }, { code: "11", name: "Sikkim" }, { code: "12", name: "Arunachal Pradesh" },
  { code: "13", name: "Nagaland" }, { code: "14", name: "Manipur" }, { code: "15", name: "Mizoram" }, { code: "16", name: "Tripura" },
  { code: "17", name: "Meghalaya" }, { code: "18", name: "Assam" }, { code: "19", name: "West Bengal" }, { code: "20", name: "Jharkhand" },
  { code: "21", name: "Odisha" }, { code: "22", name: "Chhattisgarh" }, { code: "23", name: "Madhya Pradesh" }, { code: "24", name: "Gujarat" },
  { code: "26", name: "Dadra & Nagar Haveli and Daman & Diu" }, { code: "27", name: "Maharashtra" }, { code: "29", name: "Karnataka" }, { code: "30", name: "Goa" },
  { code: "31", name: "Lakshadweep" }, { code: "32", name: "Kerala" }, { code: "33", name: "Tamil Nadu" }, { code: "34", name: "Puducherry" },
  { code: "35", name: "Andaman & Nicobar Islands" }, { code: "36", name: "Telangana" }, { code: "37", name: "Andhra Pradesh" }, { code: "38", name: "Ladakh" },
  { code: "96", name: "Other country (export)" }, { code: "97", name: "Other territory" },
];
const BY_CODE = new Map(STATES.map((s) => [s.code, s.name]));
export const stateName = (code: string) => BY_CODE.get(code) ?? "";
/** Accepts "29", "29-Karnataka", "Karnataka" (any case) and returns the 2-digit GST code, or "". */
export function stateCodeOf(input: string | null | undefined): string {
  const v = (input ?? "").trim();
  if (!v) return "";
  const lead = /^(\d{2})\b/.exec(v);
  if (lead && BY_CODE.has(lead[1]!)) return lead[1]!;
  const low = v.toLowerCase().replace(/&/g, "and");
  const hit = STATES.find((s) => s.name.toLowerCase().replace(/&/g, "and") === low) ?? STATES.find((s) => low.includes(s.name.toLowerCase().replace(/&/g, "and")));
  return hit?.code ?? "";
}
export const placeLabel = (code: string) => (code ? `${code}-${stateName(code)}` : "");

/* ---------------------------------------------------------------- GSTIN / PAN */

const GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** The check character that the 15th position of a GSTIN must have, computed from the first 14. */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = GST_CHARS.indexOf(first14[i]!);
    if (v < 0) return "";
    const product = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GST_CHARS[(36 - (sum % 36)) % 36]!;
}
const GSTIN_SHAPE = /^(\d{2})([A-Z]{5}\d{4}[A-Z])([1-9A-Z])Z([0-9A-Z])$/;
export const normGstin = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, "").toUpperCase();
/** Full GSTIN validation: shape, a real state code, and the checksum. A made-up or placeholder GSTIN fails here. */
export function isValidGstin(v: string | null | undefined): boolean {
  const g = normGstin(v);
  const m = GSTIN_SHAPE.exec(g);
  if (!m || !BY_CODE.has(m[1]!)) return false;
  return gstinCheckChar(g.slice(0, 14)) === g[14];
}
export const gstinState = (v: string) => (isValidGstin(v) ? normGstin(v).slice(0, 2) : "");
export const gstinPan = (v: string) => (isValidGstin(v) ? normGstin(v).slice(2, 12) : "");

export const normPan = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, "").toUpperCase();
export const isValidPan = (v: string | null | undefined) => /^[A-Z]{5}\d{4}[A-Z]$/.test(normPan(v));
export const isValidIfsc = (v: string | null | undefined) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test((v ?? "").trim().toUpperCase());
export const isValidHsn = (v: string | null | undefined) => /^\d{4}(\d{2}(\d{2})?)?$/.test((v ?? "").trim());

/* ---------------------------------------------------------------- financial year (1 April to 31 March) */

/** "2026-27" for any date between 1 Apr 2026 and 31 Mar 2027. */
export function fyOf(d: Date | string): string {
  const x = new Date(d);
  const startYear = x.getMonth() >= 3 ? x.getFullYear() : x.getFullYear() - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}
export const fyRange = (fy: string) => {
  const start = Number(fy.slice(0, 4));
  return { from: new Date(start, 3, 1), to: new Date(start + 1, 2, 31, 23, 59, 59, 999) };
};
/** Quarter 1..4 of the financial year (Q1 = Apr-Jun). */
export const quarterOf = (d: Date | string) => Math.floor(((new Date(d).getMonth() + 9) % 12) / 3) + 1;
export function quarterRange(fy: string, q: number) {
  const startYear = Number(fy.slice(0, 4));
  const startMonth = 3 + (q - 1) * 3;
  return { from: new Date(startYear, startMonth, 1), to: new Date(startYear, startMonth + 3, 0, 23, 59, 59, 999) };
}
/** "2026-11" style GST return period for a date. */
export const periodOf = (d: Date | string) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`; };
export const periodRange = (period: string) => { const [y, m] = period.split("-").map(Number); return { from: new Date(y!, m! - 1, 1), to: new Date(y!, m!, 0, 23, 59, 59, 999) }; };

/** "NXT/2026-27/0001" */
export const formatNumber = (prefix: string, fy: string, n: number, padding = 4) => `${prefix}/${fy}/${String(n).padStart(padding, "0")}`;

/** GSTR-1 and GSTR-3B for the month `period` (YYYY-MM) are due on the 11th and 20th of the next month. */
export function gstDeadlines(today: Date) {
  const out: { form: "GSTR-1" | "GSTR-3B"; period: string; due: Date }[] = [];
  for (let back = 1; back <= 2; back++) {
    const p = new Date(today.getFullYear(), today.getMonth() - back, 1);
    const period = periodOf(p);
    out.push({ form: "GSTR-1", period, due: new Date(p.getFullYear(), p.getMonth() + 1, 11) });
    out.push({ form: "GSTR-3B", period, due: new Date(p.getFullYear(), p.getMonth() + 1, 20) });
  }
  return out;
}

export const AGEING_BUCKETS = ["0-30", "31-60", "61-90", "90+"] as const;
/** Days overdue (0 if not yet due) to a bucket. Measured from the due date. */
export function ageingBucket(daysOverdue: number): (typeof AGEING_BUCKETS)[number] {
  if (daysOverdue <= 30) return "0-30";
  if (daysOverdue <= 60) return "31-60";
  if (daysOverdue <= 90) return "61-90";
  return "90+";
}
