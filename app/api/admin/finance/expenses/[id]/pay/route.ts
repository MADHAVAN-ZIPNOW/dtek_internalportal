import { route } from "@/lib/api";
import { payClaim, paymentSchema } from "@/server/services/finance/payments";

export const POST = route({ need: "finance.approve", body: paymentSchema }, async ({ user, params, body }) => payClaim(user, (params as { id: string }).id, body));
