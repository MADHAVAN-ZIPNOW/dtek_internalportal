import { route } from "@/lib/api";
import { hsnSummaryReport } from "@/server/services/finance/gst";

/** HSN summary of outward supplies. Filter: ?period=YYYY-MM */
export const GET = route({ need: "finance.view" }, async ({ query }) => hsnSummaryReport(query));
