import { route } from "@/lib/api";
import { gstr3bReport } from "@/server/services/finance/gst";

/** GSTR-3B preparation data. Filter: ?period=YYYY-MM */
export const GET = route({ need: "finance.view" }, async ({ query }) => gstr3bReport(query));
