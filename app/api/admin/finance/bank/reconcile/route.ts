import { route } from "@/lib/api";
import { badRequest } from "@/lib/api";
import { reconciliationView } from "@/server/services/finance/bank";

export const GET = route({ need: "finance.view" }, async ({ query }) => {
  const accountId = query.get("accountId");
  if (!accountId) throw badRequest("Choose an account.");
  return reconciliationView(accountId);
});
