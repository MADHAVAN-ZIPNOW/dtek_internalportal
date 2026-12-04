import { z } from "zod";
import { route } from "@/lib/api";
import { listInvoices, saveInvoice } from "@/server/services/finance/invoices";

const body = z.object({
  mode: z.enum(["draft", "issue"]), doc: z.unknown(), sourceText: z.string().max(4000).optional(), aiGenerated: z.boolean().optional(), saveCustomer: z.boolean().optional(),
  clientTotals: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});
export const GET = route({ need: "finance.view" }, async () => listInvoices());
export const POST = route({ need: "finance.manage", body }, async ({ user, body }) => ({ item: await saveInvoice(user, body) }));
