import { route } from "@/lib/api";
import { createExpense, expenseSchema, listExpenses } from "@/server/services/finance/expenses";

export const GET = route({ need: "finance.view" }, async () => listExpenses());
export const POST = route({ need: "finance.manage", body: expenseSchema }, async ({ user, body }) => ({ item: await createExpense(user, body) }));
