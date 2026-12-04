import { z } from "zod";
import { route } from "@/lib/api";
import { updateVendor, vendorHistory } from "@/server/services/finance/parties";

export const GET = route({ need: "finance.view" }, async ({ params }) => vendorHistory((params as { id: string }).id));
export const PATCH = route({ need: "finance.manage", body: z.record(z.string(), z.unknown()) }, async ({ user, params, body }) => ({ item: await updateVendor(user, (params as { id: string }).id, body) }));
