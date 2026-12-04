import { route } from "@/lib/api";
import { createVendor, listVendors, vendorSchema } from "@/server/services/finance/parties";

export const GET = route({ need: "finance.view" }, async () => ({ items: await listVendors() }));
export const POST = route({ need: "finance.manage", body: vendorSchema }, async ({ user, body }) => ({ item: await createVendor(user, body) }));
