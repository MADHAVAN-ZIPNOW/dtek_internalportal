import { z } from "zod";
import { route } from "@/lib/api";
import { getInvoice, saveInvoice } from "@/server/services/finance/invoices";

const body = z.object({
  mode: z.enum(["draft", "issue"]), doc: z.unknown(), sourceText: z.string().max(4000).optional(), aiGenerated: z.boolean().optional(), saveCustomer: z.boolean().optional(),
  clientTotals: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});
export const GET = route({ need: "finance.view" }, async ({ params }) => ({ item: await getInvoice((params as { id: string }).id) }));
/** Update a draft, or issue it (mode "issue"). An issued invoice cannot be edited. */
export const PUT = route({ need: "finance.manage", body }, async ({ user, params, body }) => ({ item: await saveInvoice(user, { ...body, id: (params as { id: string }).id }) }));
