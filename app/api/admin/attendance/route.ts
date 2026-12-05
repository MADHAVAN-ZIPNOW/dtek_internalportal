import { route } from "@/lib/api";
import { everyone } from "@/server/services/attendance";
import { todayKey } from "@/features/leave/dates";

/** Whole-company attendance: HR and Super Admin only (hr.manage). */
export const GET = route({ need: "hr.manage" }, async ({ query }) => {
  const t = todayKey();
  const y = Math.min(2100, Math.max(2000, Number(query.get("year")) || Number(t.slice(0, 4))));
  const m = Math.min(12, Math.max(1, Number(query.get("month")) || Number(t.slice(5, 7))));
  return everyone(y, m);
});
