import { route } from "@/lib/api";
import { REPORT_IDS } from "@/lib/finance/reports-math";
import { badRequest } from "@/lib/api";
import { buildReport } from "@/server/services/finance/export";

/** One report as JSON: { id, title, subtitle, note, sections: [{ title, columns, rows, totals }] }. Filters: ?fy= ?from= ?to= ?period= */
export const GET = route({ need: "finance.view" }, async ({ params, query }) => {
  if (!REPORT_IDS.includes(params.id)) throw badRequest("Unknown report.");
  return buildReport(params.id, query);
});
