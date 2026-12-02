import { route } from "@/lib/api";
import { balances, listTypes, workflowSettings } from "@/server/services/leave";
import { todayKey } from "@/features/leave/dates";

export const GET = route({ need: "leave.apply" }, async ({ user }) => {
  const year = Number(todayKey().slice(0, 4));
  const [bal, types, wf] = await Promise.all([balances(user.uid, year), listTypes(), workflowSettings()]);
  return { year, balances: bal, types: types.map((t) => ({ id: t.id, name: t.name, code: t.code, color: t.color, requiresAttachment: t.requiresAttachment, paid: t.paid })), workflow: wf };
});
