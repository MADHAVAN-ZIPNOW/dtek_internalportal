import { route } from "@/lib/api";
import { decideExpense, decisionSchema } from "@/server/services/finance/expenses";

export const POST = route({ need: "finance.approve", body: decisionSchema }, async ({ user, params, body }) => ({ item: await decideExpense(user, (params as { id: string }).id, body) }));
