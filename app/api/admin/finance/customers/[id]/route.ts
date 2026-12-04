import { z } from "zod";
import { route } from "@/lib/api";
import { customerHistory, updateCustomer } from "@/server/services/finance/parties";

export const GET = route({ need: "finance.view" }, async ({ params }) => customerHistory((params as { id: string }).id));
export const PATCH = route({ need: "finance.manage", body: z.record(z.string(), z.unknown()) }, async ({ user, params, body }) => ({ item: await updateCustomer(user, (params as { id: string }).id, body) }));
