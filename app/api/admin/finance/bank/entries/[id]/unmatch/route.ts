import { route } from "@/lib/api";
import { unmatchEntry } from "@/server/services/finance/bank";

export const POST = route({ need: "finance.manage" }, async ({ user, params }) => ({ item: await unmatchEntry(user, (params as { id: string }).id) }));
