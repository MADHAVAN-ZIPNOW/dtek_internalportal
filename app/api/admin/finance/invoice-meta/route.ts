import { route } from "@/lib/api";
import { invoiceMeta } from "@/server/services/finance/invoices";

export const GET = route({ need: "finance.view" }, async () => invoiceMeta());
