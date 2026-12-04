import { route } from "@/lib/api";
import { createCustomer, customerSchema, listCustomers } from "@/server/services/finance/parties";

export const GET = route({ need: "finance.view" }, async () => ({ items: await listCustomers() }));
export const POST = route({ need: "finance.manage", body: customerSchema }, async ({ user, body }) => ({ item: await createCustomer(user, body) }));
