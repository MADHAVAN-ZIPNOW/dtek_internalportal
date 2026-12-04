import { route } from "@/lib/api";
import { voidBill } from "@/server/services/finance/bills";
import { reasonSchema } from "@/server/services/finance/payments";

export const POST = route({ need: "finance.manage", body: reasonSchema }, async ({ user, params, body }) => ({ item: await voidBill(user, (params as { id: string }).id, body.reason) }));
