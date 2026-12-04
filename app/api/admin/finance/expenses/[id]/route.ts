import { route } from "@/lib/api";
import { expenseSchema, updateExpense } from "@/server/services/finance/expenses";

export const PATCH = route({ need: "finance.manage", body: expenseSchema }, async ({ user, params, body }) => ({ item: await updateExpense(user, (params as { id: string }).id, body) }));
