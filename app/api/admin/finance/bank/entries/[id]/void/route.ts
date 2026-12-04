import { route } from "@/lib/api";
import { voidEntry } from "@/server/services/finance/bank";
import { reasonSchema } from "@/server/services/finance/payments";

export const POST = route({ need: "finance.manage", body: reasonSchema }, async ({ user, params, body }) => ({ item: await voidEntry(user, (params as { id: string }).id, body.reason) }));
