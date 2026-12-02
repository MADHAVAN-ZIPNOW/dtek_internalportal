import { route } from "@/lib/api";
import { getItem, updateItem, updateSchema } from "@/server/services/hr-requests";

export const GET = route({ need: "it.manage" }, async ({ user, params }) => {
  const { id } = params as { id: string };
  return { item: await getItem("it", user, id, true) };
});
export const PATCH = route({ need: "it.manage", body: updateSchema }, async ({ user, params, body }) => {
  const { id } = params as { id: string };
  return { item: await updateItem("it", user, id, body) };
});
