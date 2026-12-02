/** Pure date helpers shared by server and client. Dates travel as "YYYY-MM-DD" keys and are stored as UTC midnight. */
export const keyOf = (d: Date) => d.toISOString().slice(0, 10);
export const fromKey = (k: string) => new Date(`${k}T00:00:00.000Z`);
export const isKey = (k: unknown): k is string => typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k) && !Number.isNaN(fromKey(k).getTime());

/** Today's date in the company time zone (India). */
export const todayKey = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

export const addDays = (k: string, n: number) => { const d = fromKey(k); d.setUTCDate(d.getUTCDate() + n); return keyOf(d); };
export const isWeekend = (k: string) => { const w = fromKey(k).getUTCDay(); return w === 0 || w === 6; };
export function eachDay(a: string, b: string) {
  const out: string[] = [];
  for (let k = a, i = 0; k <= b && i < 800; k = addDays(k, 1), i++) out.push(k);
  return out;
}
export const monthKeys = (year: number, month: number) => {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const last = keyOf(new Date(Date.UTC(year, month, 0)));
  return { first, last, days: eachDay(first, last) };
};
/** Working days between two keys, skipping weekends and the given (non-optional) holiday keys. Half day counts 0.5. */
export function workingDays(a: string, b: string, holidays: Set<string>, half = false) {
  if (b < a) return 0;
  const n = eachDay(a, b).filter((k) => !isWeekend(k) && !holidays.has(k)).length;
  return half ? (n > 0 ? 0.5 : 0) : n;
}
