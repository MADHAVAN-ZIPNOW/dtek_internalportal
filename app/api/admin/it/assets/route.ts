import { route } from "@/lib/api";
import { db } from "@/lib/db";
import { assetSchema, createAsset, listAssets } from "@/server/services/it";

export const GET = route({ need: "it.manage" }, async () => {
  const [items, people] = await Promise.all([listAssets(), db.user.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } })]);
  return { items, people };
});
export const POST = route({ need: "it.manage", body: assetSchema }, async ({ user, body }) => ({ item: await createAsset(user, body) }));
