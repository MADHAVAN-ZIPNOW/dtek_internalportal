import { route } from "@/lib/api";
import { payBill, paymentSchema } from "@/server/services/finance/payments";

export const POST = route({ need: "finance.manage", body: paymentSchema }, async ({ user, params, body }) => payBill(user, (params as { id: string }).id, body));
