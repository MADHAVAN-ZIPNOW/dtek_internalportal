import { route } from "@/lib/api";
import { accountSchema, createAccount, listAccounts } from "@/server/services/finance/bank";

export const GET = route({ need: "finance.view" }, async () => ({ items: await listAccounts() }));
export const POST = route({ need: "finance.manage", body: accountSchema }, async ({ user, body }) => ({ item: await createAccount(user, body) }));
