import { z } from "zod";
import { route } from "@/lib/api";
import { assignAsset } from "@/server/services/it";

export const POST = route({ need: "it.manage", body: z.object({ userId: z.string().min(1, "Choose an employee.") }) }, async ({ user, params, body }) => {
  const { id } = params as { id: string };
  await assignAsset(user, id, body.userId);
  return { ok: true };
});
