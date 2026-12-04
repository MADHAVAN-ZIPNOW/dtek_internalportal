import { z } from "zod";
import { route } from "@/lib/api";
import { cancelInvoice } from "@/server/services/finance/invoices";

export const POST = route({ need: "finance.manage", body: z.object({ reason: z.string().trim().min(3, "Give a reason").max(300) }) }, async ({ user, params, body }) => ({ item: await cancelInvoice(user, (params as { id: string }).id, body.reason) }));
