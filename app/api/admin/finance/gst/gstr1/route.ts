import { route } from "@/lib/api";
import { gstr1Report } from "@/server/services/finance/gst";

/** GSTR-1 preparation data. Filter: ?period=YYYY-MM */
export const GET = route({ need: "finance.view" }, async ({ query }) => gstr1Report(query));
