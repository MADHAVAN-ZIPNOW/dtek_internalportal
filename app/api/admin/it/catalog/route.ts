import { route } from "@/lib/api";
import { catalogSchema, getCatalog, saveCatalog } from "@/server/services/it";

export const GET = route({ need: "it.manage" }, async () => ({ items: await getCatalog(true) }));
export const PUT = route({ need: "it.manage", body: catalogSchema }, async ({ user, body }) => {
  await saveCatalog(user, body.items);
  return { items: body.items };
});
