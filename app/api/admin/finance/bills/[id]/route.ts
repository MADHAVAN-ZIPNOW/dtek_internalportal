import { route } from "@/lib/api";
import { billDetail, billSchema, updateBill } from "@/server/services/finance/bills";

export const GET = route({ need: "finance.view" }, async ({ params }) => ({ item: await billDetail((params as { id: string }).id) }));
export const PATCH = route({ need: "finance.manage", body: billSchema }, async ({ user, params, body }) => ({ item: await updateBill(user, (params as { id: string }).id, body) }));
