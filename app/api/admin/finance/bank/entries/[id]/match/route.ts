import { route } from "@/lib/api";
import { matchEntry, matchSchema } from "@/server/services/finance/bank";

export const POST = route({ need: "finance.manage", body: matchSchema }, async ({ user, params, body }) => ({ item: await matchEntry(user, (params as { id: string }).id, body) }));
