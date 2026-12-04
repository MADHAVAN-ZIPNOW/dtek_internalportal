import { route } from "@/lib/api";
import { runExport } from "@/server/services/finance/export";

/** ?report=<id>&format=csv|xlsx|pdf|json&fy=&from=&to=&period= . Every export is written to the audit log. */
export const GET = route({ need: "finance.view" }, async ({ user, query }) => runExport(user, query));
