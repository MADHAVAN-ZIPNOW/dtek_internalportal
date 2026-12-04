import { route } from "@/lib/api";
import { badRequest } from "@/lib/api";
import { createEntry, entrySchema, listEntries } from "@/server/services/finance/bank";

export const GET = route({ need: "finance.view" }, async ({ query }) => {
  const accountId = query.get("accountId");
  if (!accountId) throw badRequest("Choose an account.");
  return { items: await listEntries(accountId, { status: query.get("status") ?? undefined, from: query.get("from") ?? undefined, to: query.get("to") ?? undefined }) };
});
export const POST = route({ need: "finance.manage", body: entrySchema }, async ({ user, body }) => ({ item: await createEntry(user, body) }));
