import { route } from "@/lib/api";
import { listFinanceAudit } from "@/server/services/finance/audit-trail";

export const GET = route({ need: "finance.view" }, async ({ query }) => listFinanceAudit(query));
