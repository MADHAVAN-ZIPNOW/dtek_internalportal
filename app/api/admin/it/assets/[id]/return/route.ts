import { z } from "zod";
import { route } from "@/lib/api";
import { returnAsset } from "@/server/services/it";

export const POST = route({ need: "it.manage", body: z.object({ status: z.enum(["IN_STOCK", "REPAIR"]).default("IN_STOCK") }) }, async ({ user, params, body }) => {
  const { id } = params as { id: string };
  await returnAsset(user, id, body.status);
  return { ok: true };
});
