import { route } from "@/lib/api";
import { gstLedgerReport } from "@/server/services/finance/gst";

/** CGST / SGST / IGST ledger with ITC utilisation. Filter: ?period=YYYY-MM */
export const GET = route({ need: "finance.view" }, async ({ query }) => gstLedgerReport(query));
