/**
 * Payroll cost summary: totals per department, read only. Individual salaries are never returned: the query selects only the pay figures and the
 * department name (no user id, no name), and small groups are merged / hidden so one person's pay cannot be worked out from a total.
 */
import { db } from "@/lib/db";
import { D, r2 } from "@/lib/finance/money";
import { suppressSmallGroups, type PayrollGroup, type PayrollRow } from "@/lib/finance/ops";

export const MIN_GROUP = 3;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

async function monthRows(month: number, year: number): Promise<{ rows: PayrollRow[]; total: PayrollGroup & { hiddenGroup: boolean } }> {
  const slips = await db.payslip.findMany({
    where: { month, year },
    select: { basic: true, hra: true, allowances: true, bonus: true, pf: true, tax: true, otherDeductions: true, netPay: true, user: { select: { profile: { select: { department: { select: { name: true } } } } } } },
  });
  const by = new Map<string, PayrollGroup>();
  for (const s of slips) {
    const name = s.user.profile?.department.name ?? "Unassigned";
    const g = by.get(name) ?? { name, headcount: 0, gross: 0, deductions: 0, net: 0 };
    g.headcount += 1;
    g.gross = r2(D(g.gross).plus(s.basic).plus(s.hra).plus(s.allowances).plus(s.bonus)).toNumber();
    g.deductions = r2(D(g.deductions).plus(s.pf).plus(s.tax).plus(s.otherDeductions)).toNumber();
    g.net = r2(D(g.net).plus(s.netPay)).toNumber();
    by.set(name, g);
  }
  const rows = suppressSmallGroups([...by.values()], MIN_GROUP);
  // the total counts only what is shown, otherwise (total - visible rows) would reveal a hidden group
  const shown = rows.filter((r) => !r.hidden);
  const sums = shown.reduce<PayrollGroup>((a, r) => ({ ...a, headcount: a.headcount + r.headcount, gross: r2(D(a.gross).plus(r.gross)).toNumber(), deductions: r2(D(a.deductions).plus(r.deductions)).toNumber(), net: r2(D(a.net).plus(r.net)).toNumber() }), { name: "Total", headcount: 0, gross: 0, deductions: 0, net: 0 });
  const total = { ...sums, hiddenGroup: rows.some((r) => r.hidden) };
  return { rows, total };
}

export async function payrollCost(month?: number, year?: number) {
  const periods = await db.payslip.groupBy({ by: ["year", "month"], orderBy: [{ year: "desc" }, { month: "desc" }] });
  if (!periods.length) return { empty: true as const, periods: [], note: NOTE };
  const sel = month && year ? { month, year } : { month: periods[0]!.month, year: periods[0]!.year };
  const { rows, total } = await monthRows(sel.month, sel.year);
  const trend: { label: string; month: number; year: number; total: number; headcount: number }[] = [];
  for (let k = 5; k >= 0; k--) {
    const d = new Date(sel.year, sel.month - 1 - k, 1);
    const m = d.getMonth() + 1, y = d.getFullYear();
    if (!periods.some((p) => p.month === m && p.year === y)) { trend.push({ label: `${MONTHS[m - 1]} ${String(y).slice(2)}`, month: m, year: y, total: 0, headcount: 0 }); continue; }
    const t = (await monthRows(m, y)).total;
    trend.push({ label: `${MONTHS[m - 1]} ${String(y).slice(2)}`, month: m, year: y, total: t.gross, headcount: t.headcount });
  }
  return { empty: false as const, month: sel.month, year: sel.year, label: `${MONTHS[sel.month - 1]} ${sel.year}`, rows, total, trend, periods: periods.map((p) => ({ month: p.month, year: p.year, label: `${MONTHS[p.month - 1]} ${p.year}` })), minGroup: MIN_GROUP, note: NOTE };
}
const NOTE = "Individual salaries are intentionally not shown. Teams with fewer than 3 people are combined so that no one person's pay can be worked out.";
