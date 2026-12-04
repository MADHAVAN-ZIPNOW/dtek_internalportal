import { route } from "@/lib/api";
import { voidExpense } from "@/server/services/finance/expenses";
import { reasonSchema } from "@/server/services/finance/payments";

export const POST = route({ need: "finance.manage", body: reasonSchema }, async ({ user, params, body }) => ({ item: await voidExpense(user, (params as { id: string }).id, body.reason) }));
