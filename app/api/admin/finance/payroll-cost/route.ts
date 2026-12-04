import { route } from "@/lib/api";
import { payrollCost } from "@/server/services/finance/payroll-cost";

export const GET = route({ need: "finance.view" }, async ({ query }) => {
  const m = Number(query.get("month")), y = Number(query.get("year"));
  const ok = m >= 1 && m <= 12 && y > 2000;
  return payrollCost(ok ? m : undefined, ok ? y : undefined);
});
