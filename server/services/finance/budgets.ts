/** Budgets per department and/or project, per category, per financial-year quarter, with actual vs planned. Create and edit only (no deletes). */
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, notFound } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { D, r2 } from "@/lib/finance/money";
import { budgetMath } from "@/lib/finance/ops";
import { fyOf, fyRange, quarterOf, quarterRange } from "@/lib/finance/india";
import { cleanText, FINANCE_CATEGORIES, finAudit, moneyInput, plain, snap } from "./core";

export const budgetSchema = z.object({
  fy: z.string().regex(/^\d{4}-\d{2}$/, "Use a financial year like 2026-27"),
  quarter: z.coerce.number().int().min(1).max(4),
  departmentId: z.string().optional().nullable(),
  project: cleanText(100),
  category: cleanText(60),
  planned: moneyInput,
  note: cleanText(300),
});
type BudgetInput = z.infer<typeof budgetSchema>;

async function checked(i: BudgetInput) {
  if (!i.departmentId && !i.project) throw badRequest("Choose a department, a project, or both.", { departmentId: "Choose a department or enter a project" });
  if (i.departmentId && !(await db.department.findUnique({ where: { id: i.departmentId }, select: { id: true } }))) throw badRequest("Choose a department.", { departmentId: "Choose a department" });
}

export async function listBudgets(fy: string, quarter?: number) {
  const range = quarter ? quarterRange(fy, quarter) : fyRange(fy);
  const [rows, depts, expenses, bills] = await Promise.all([
    db.budget.findMany({ where: { fy, ...(quarter ? { quarter } : {}) }, orderBy: [{ quarter: "asc" }, { createdAt: "asc" }] }),
    db.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.expense.findMany({ where: { status: { in: ["APPROVED", "PAID"] }, expenseDate: { gte: range.from, lte: range.to } }, select: { departmentId: true, project: true, category: true, amount: true, gstAmount: true, expenseDate: true } }),
    db.bill.findMany({ where: { status: { not: "VOID" }, billDate: { gte: range.from, lte: range.to } }, select: { departmentId: true, project: true, category: true, taxable: true, billDate: true } }),
  ]);
  const dn = new Map(depts.map((d) => [d.id, d.name]));
  const spend = [
    ...expenses.map((e) => ({ departmentId: e.departmentId, project: e.project, category: e.category, date: e.expenseDate, amount: D(e.amount).minus(D(e.gstAmount)) })),
    ...bills.map((b) => ({ departmentId: b.departmentId, project: b.project, category: b.category, date: b.billDate, amount: D(b.taxable) })),
  ];
  const items = rows.map((b) => {
    const r = quarterRange(b.fy, b.quarter);
    const actual = spend.filter((s) =>
      s.date >= r.from && s.date <= r.to && (!b.departmentId || s.departmentId === b.departmentId) && (!b.project || s.project.toLowerCase() === b.project.toLowerCase()) && (!b.category || s.category === b.category),
    ).reduce((a, s) => a.plus(s.amount), D(0));
    return { ...plain(b), departmentName: b.departmentId ? dn.get(b.departmentId) ?? "" : "", actual: r2(actual).toNumber(), ...budgetMath(b.planned, actual) };
  });
  // planned vs actual per department for the chart (project-only budgets are grouped under their project name)
  const by = new Map<string, { name: string; planned: number; actual: number }>();
  for (const i of items) {
    const name = i.departmentName || `Project: ${i.project}`;
    const g = by.get(name) ?? { name, planned: 0, actual: 0 };
    g.planned = r2(D(g.planned).plus(i.planned)).toNumber(); g.actual = r2(D(g.actual).plus(i.actual)).toNumber();
    by.set(name, g);
  }
  const now = new Date(), y = Number(fyOf(now).slice(0, 4));
  return {
    items, chart: [...by.values()], options: { departments: depts, categories: FINANCE_CATEGORIES, fys: [`${y - 1}-${String(y % 100).padStart(2, "0")}`, fyOf(now), `${y + 1}-${String((y + 2) % 100).padStart(2, "0")}`], currentFy: fyOf(now), currentQuarter: quarterOf(now) },
  };
}

export async function createBudget(user: SessionUser, i: BudgetInput) {
  await checked(i);
  return db.$transaction(async (tx) => {
    const row = await tx.budget.create({ data: { fy: i.fy, quarter: i.quarter, departmentId: i.departmentId || null, project: i.project, category: i.category, planned: i.planned.toFixed(2), note: i.note, createdById: user.uid } });
    await finAudit(tx, user, "budget.create", "Budget", row.id, `${i.fy} Q${i.quarter} ${row.planned}`, { after: snap(row) });
    return plain(row);
  });
}

export async function updateBudget(user: SessionUser, id: string, i: BudgetInput) {
  await checked(i);
  return db.$transaction(async (tx) => {
    const before = await tx.budget.findUnique({ where: { id } });
    if (!before) throw notFound("Budget not found.");
    const row = await tx.budget.update({ where: { id }, data: { fy: i.fy, quarter: i.quarter, departmentId: i.departmentId || null, project: i.project, category: i.category, planned: i.planned.toFixed(2), note: i.note } });
    await finAudit(tx, user, "budget.update", "Budget", id, `${i.fy} Q${i.quarter}`, { before: snap(before), after: snap(row) });
    return plain(row);
  });
}
