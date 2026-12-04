import { route } from "@/lib/api";
import { invoicePaymentSchema, recordInvoicePayment } from "@/server/services/finance/invoice-payments";

export const POST = route({ need: "finance.manage", body: invoicePaymentSchema }, async ({ user, params, body }) => ({ item: await recordInvoicePayment(user, (params as { id: string }).id, body) }));
