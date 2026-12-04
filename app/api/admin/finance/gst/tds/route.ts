import { route } from "@/lib/api";
import { tdsReport } from "@/server/services/finance/gst";

/** TDS deducted and receivable. Filter: ?fy= or ?from=&to=.*/
export const GET = route({ need: "finance.view" }, async ({ query }) => tdsReport(query));
