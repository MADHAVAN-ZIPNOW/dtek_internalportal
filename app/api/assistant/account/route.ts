import { z } from "zod";
import { route, badRequest } from "@/lib/api";
import { setActive } from "@/server/services/assistant/accounts";
import { db } from "@/lib/db";

/** Admin only: choose which Claude account the whole assistant uses. Saves the NAME only. */
export const PUT = route({ need: "settings.manage", body: z.object({ account: z.string().min(1).max(60) }) }, async ({ user, body }) => {
  if (!(await setActive(body.account))) throw badRequest("Unknown Claude account.");
  await db.auditLog.create({ data: { actorId: user.uid, action: "assistant.account", entity: "SystemSetting", entityId: "assistant.account", detail: `Assistant now uses the "${body.account}" Claude account` } }).catch(() => {});
  return { ok: true };
});
