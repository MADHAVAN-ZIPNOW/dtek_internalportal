import { route } from "@/lib/api";
import { budgetSchema, updateBudget } from "@/server/services/finance/budgets";

export const PATCH = route({ need: "finance.manage", body: budgetSchema }, async ({ user, params, body }) => ({ item: await updateBudget(user, (params as { id: string }).id, body) }));
