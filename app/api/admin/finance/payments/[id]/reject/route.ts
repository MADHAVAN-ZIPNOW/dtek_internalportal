import { route } from "@/lib/api";
import { noteSchema, rejectPayment } from "@/server/services/finance/payments";

export const POST = route({ need: "finance.approve", body: noteSchema }, async ({ user, params, body }) => rejectPayment(user, (params as { id: string }).id, body.note));
