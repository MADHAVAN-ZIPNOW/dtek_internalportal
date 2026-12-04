import { route } from "@/lib/api";
import { approveBill, approveSchema } from "@/server/services/finance/bills";

export const POST = route({ need: "finance.approve", body: approveSchema }, async ({ user, params, body }) => ({ item: await approveBill(user, (params as { id: string }).id, body.note) }));
