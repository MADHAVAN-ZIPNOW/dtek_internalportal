import { z } from "zod";
import { route } from "@/lib/api";
import { updateAccount } from "@/server/services/finance/bank";

export const PATCH = route({ need: "finance.manage", body: z.record(z.string(), z.unknown()) }, async ({ user, params, body }) => ({ item: await updateAccount(user, (params as { id: string }).id, body) }));
