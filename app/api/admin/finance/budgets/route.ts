import { route } from "@/lib/api";
import { badRequest } from "@/lib/api";
import { fyOf, quarterOf } from "@/lib/finance/india";
import { budgetSchema, createBudget, listBudgets } from "@/server/services/finance/budgets";

export const GET = route({ need: "finance.view" }, async ({ query }) => {
  const fy = query.get("fy") || fyOf(new Date());
  if (!/^[0-9]{4}-[0-9]{2}$/.test(fy)) throw badRequest("Use a financial year like 2026-27.");
  const q = query.get("quarter");
  return listBudgets(fy, q === "all" ? undefined : Number(q) || quarterOf(new Date()));
});
export const POST = route({ need: "finance.manage", body: budgetSchema }, async ({ user, body }) => ({ item: await createBudget(user, body) }));
