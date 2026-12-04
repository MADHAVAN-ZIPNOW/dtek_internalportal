import { route } from "@/lib/api";
import { financeDashboard } from "@/server/services/finance/dashboard";

export const GET = route({ need: "finance.view" }, async ({ query }) => financeDashboard(query.get("fy")));
