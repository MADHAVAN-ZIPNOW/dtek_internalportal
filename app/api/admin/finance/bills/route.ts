import { route } from "@/lib/api";
import { billSchema, createBill, listBills } from "@/server/services/finance/bills";

export const GET = route({ need: "finance.view" }, async () => listBills());
export const POST = route({ need: "finance.manage", body: billSchema }, async ({ user, body }) => ({ item: await createBill(user, body) }));
