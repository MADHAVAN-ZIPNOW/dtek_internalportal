import { z } from "zod";
import { route } from "@/lib/api";
import { decideAssetRequest } from "@/server/services/it";

export const POST = route({ need: "it.manage", body: z.object({ approve: z.boolean() }) }, async ({ user, params, body }) => {
  const { id } = params as { id: string };
  await decideAssetRequest(user, id, body.approve);
  return { ok: true };
});
