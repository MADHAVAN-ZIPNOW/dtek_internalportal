import { z } from "zod";
import { route, audit } from "@/lib/api";
import { saveSettings, workflowSettings } from "@/server/services/leave";

const schema = z.object({ levels: z.number().int().min(1).max(2), autoApproveDays: z.number().min(0, "Cannot be negative.").max(30, "Keep this at 30 days or fewer.") });
export const GET = route({ need: "hr.manage" }, async () => workflowSettings());
export const PUT = route({ need: "hr.manage", body: schema }, async ({ user, body }) => {
  const before = await workflowSettings();
  await saveSettings(body);
  await audit(user, "leave.workflow.update", "SystemSetting", "workflow.leave", `levels ${before.levels}->${body.levels}, autoApproveDays ${before.autoApproveDays}->${body.autoApproveDays}`);
  return body;
});
