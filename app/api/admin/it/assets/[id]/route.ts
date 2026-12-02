import { route } from "@/lib/api";
import { assetHistory, assetSchema, deleteAsset, updateAsset } from "@/server/services/it";

export const GET = route({ need: "it.manage" }, async ({ params }) => {
  const { id } = params as { id: string };
  return assetHistory(id);
});
export const PATCH = route({ need: "it.manage", body: assetSchema.partial() }, async ({ user, params, body }) => {
  const { id } = params as { id: string };
  return { item: await updateAsset(user, id, body) };
});
export const DELETE = route({ need: "it.manage" }, async ({ user, params }) => {
  const { id } = params as { id: string };
  await deleteAsset(user, id);
  return { ok: true };
});
