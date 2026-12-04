import { route } from "@/lib/api";
import { reasonSchema, voidPayment } from "@/server/services/finance/payments";

export const POST = route({ need: "finance.manage", body: reasonSchema }, async ({ user, params, body }) => voidPayment(user, (params as { id: string }).id, body.reason));
