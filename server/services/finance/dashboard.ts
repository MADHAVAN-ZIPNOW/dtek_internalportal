/** The Finance dashboard: KPI cards, chart series and alerts, all computed with decimal-safe maths from the books. Read-only. */
import { db } from "@/lib/db";
import { D, Decimal, num, sum } from "@/lib/finance/money";
import { fyOf, fyRange, gstDeadlines, periodOf, quarterOf, quarterRange } from "@/lib/finance/india";
import { AGEING_COLUMNS, ageingTotals, bucketByMonth, cashFlowByMonth, fyMonths, gstPayable, gstTotals, groupSum } from "@/lib/finance/reports-math";
import { departmentNames, loadCashMovements, loadCosts, loadOpenBills, loadOpenInvoices, loadRevenue, openingCash } from "./reports";

const DAY = 86_400_000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const series = (g: { name: string; value: Decimal }[]) => g.map((x) => ({ name: x.name, value: num(x.value) }));
/** Top N plus an "Other" bar so a chart never has dozens of slices. */
function topN(g: { name: string; value: Decimal }[], n: number) {
  if (g.length <= n) return series(g);
  const rest = sum(g.slice(n).map((x) => x.value));
  return [...series(g.slice(0, n)), { name: "Other", value: num(rest) }];
}

export async function financeDashboard(fyParam?: string | null) {
  const today = new Date();
  const fy = fyParam && /^\d{4}-\d{2}$/.test(fyParam) ? fyParam : fyOf(today);
  const { from, to } = fyRange(fy);
  const months = fyMonths(fy);
  const thisMonthFrom = new Date(today.getFullYear(), today.getMonth(), 1), thisMonthTo = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59, 999);
  const period = periodOf(today);
  const budgetFy = fyOf(today), budgetQ = quarterOf(today), qr = quarterRange(budgetFy, budgetQ);

  const [counts, revenue, costs, monthCosts, openInv, openBills, accountSum, bankSum, mv, opening, ledger, budgets, quarterCosts, depts] = await Promise.all([
    Promise.all([db.invoice.count(), db.bill.count(), db.expense.count(), db.bankAccount.count(), db.payment.count()]),
    loadRevenue(from, to),
    loadCosts(from, to),
    loadCosts(thisMonthFrom, thisMonthTo, { payroll: false }),
    loadOpenInvoices(),
    loadOpenBills(),
    db.bankAccount.aggregate({ _sum: { openingBalance: true } }),
    db.bankEntry.aggregate({ where: { voidedAt: null }, _sum: { amount: true } }),
    loadCashMovements(from, to),
    openingCash(from),
    db.taxLedgerEntry.findMany({ where: { period, voidedAt: null, kind: { in: ["OUTPUT", "INPUT"] } }, select: { kind: true, head: true, amount: true } }),
    db.budget.findMany({ where: { fy: budgetFy, quarter: budgetQ, departmentId: { not: null } } }),
    loadCosts(qr.from, qr.to, { payroll: false }),
    departmentNames(),
  ]);

  /* KPIs */
  const revenueTotal = sum(revenue.map((x) => x.amount));
  const costTotal = sum(costs.map((x) => x.amount));
  const receivables = sum(openInv.map((i) => i.outstanding));
  const payables = sum(openBills.map((b) => b.outstanding));
  const cash = D(accountSum._sum.openingBalance).plus(D(bankSum._sum.amount));
  const monthlyExpenses = sum(monthCosts.map((c) => c.amount));
  const gst = gstTotals(ledger);
  const gstNet = gstPayable(ledger);

  /* charts */
  const revByMonth = bucketByMonth(revenue, months);
  const costByMonth = bucketByMonth(costs.map((c) => ({ date: c.date, amount: c.amount })), months);
  const flow = cashFlowByMonth(mv.inflow, mv.outflow, months, opening);
  const ageing = ageingTotals(openInv.map((i) => ({ due: i.due, outstanding: i.outstanding })), today);

  /* alerts */
  const t0 = midnight(today).getTime();
  const overdue = openInv.filter((i) => midnight(i.due).getTime() < t0);
  const dueSoon = openBills.filter((b) => { const d = midnight(b.due).getTime(); return d >= t0 && d <= t0 + 7 * DAY; });
  const billsOverdue = openBills.filter((b) => midnight(b.due).getTime() < t0);
  const gstAlerts = gstDeadlines(today).map((x) => {
    const days = Math.round((midnight(x.due).getTime() - t0) / DAY);
    return { form: x.form, period: x.period, due: x.due.toISOString(), days, status: days < 0 ? ("past" as const) : days <= 10 ? ("soon" as const) : ("upcoming" as const) };
  }).sort((a, b) => a.due.localeCompare(b.due));
  const overruns = budgets.map((b) => {
    const actual = sum(quarterCosts.filter((c) => c.departmentId === b.departmentId && (!b.category || c.category === b.category) && (!b.project || c.project.toLowerCase() === b.project.toLowerCase())).map((c) => c.amount));
    const name = (depts.get(b.departmentId!) ?? "Department") + (b.category ? ` · ${b.category}` : "") + (b.project ? ` · ${b.project}` : "");
    return { name, planned: b.planned, actual };
  }).filter((x) => x.actual.gt(x.planned)).map((x) => ({ name: x.name, planned: num(x.planned), actual: num(x.actual), over: num(x.actual.minus(x.planned)) })).sort((a, b) => b.over - a.over);

  return {
    fy, asOf: today.toISOString(), empty: counts.every((c) => c === 0),
    kpis: {
      revenue: num(revenueTotal), receivables: num(receivables), payables: num(payables), cash: num(cash), monthlyExpenses: num(monthlyExpenses),
      gstPayable: num(gstNet), gstOutput: num(gst.outputTotal), gstInput: num(gst.inputTotal), netProfit: num(revenueTotal.minus(costTotal)), expensesFy: num(costTotal),
      invoicesIssued: revenue.length, openInvoices: openInv.length, openBills: openBills.length,
    },
    revenueVsExpense: months.map((m) => ({ month: m.label, revenue: num(revByMonth[m.key]!), expense: num(costByMonth[m.key]!) })),
    ageing: AGEING_COLUMNS.map((c) => ({ name: c, value: num(ageing[c]) })),
    expenseByCategory: topN(groupSum(costs, (c) => c.category || "Uncategorised", (c) => c.amount), 7),
    expenseByDepartment: topN(groupSum(costs, (c) => (c.departmentId ? depts.get(c.departmentId) ?? "Unassigned" : "Unassigned"), (c) => c.amount), 7),
    topCustomers: series(groupSum(revenue, (r) => r.party, (r) => r.amount).slice(0, 5)),
    cashFlow: flow.map((m) => ({ month: m.label, inflow: num(m.inflow), outflow: num(m.outflow), cash: num(m.closing) })),
    alerts: {
      overdueInvoices: { count: overdue.length, amount: num(sum(overdue.map((i) => i.outstanding))), oldest: overdue.length ? overdue[0]!.due.toISOString() : null },
      billsDueSoon: { count: dueSoon.length, amount: num(sum(dueSoon.map((b) => b.outstanding))), items: dueSoon.slice(0, 5).map((b) => ({ number: b.number, vendor: b.party, due: b.due.toISOString(), amount: num(b.outstanding) })) },
      billsOverdue: { count: billsOverdue.length, amount: num(sum(billsOverdue.map((b) => b.outstanding))) },
      gst: gstAlerts,
      budgetOverruns: overruns,
      budgetQuarter: `Q${budgetQ} ${budgetFy}`,
    },
  };
}
