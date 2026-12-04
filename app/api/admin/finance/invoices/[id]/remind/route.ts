import { z } from "zod";
import { route } from "@/lib/api";
import { remindInvoice } from "@/server/services/finance/invoices";

export const maxDuration = 60;
const body = z.object({ to: z.array(z.string().trim().max(160)).min(1, "Enter an e-mail address").max(5), cc: z.array(z.string().trim().max(160)).max(5).optional(), message: z.string().trim().max(1000).optional() });
export const POST = route({ need: "finance.manage", body }, async ({ user, params, body }) => remindInvoice(user, (params as { id: string }).id, body));
