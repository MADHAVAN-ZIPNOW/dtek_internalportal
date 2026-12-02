import { route } from "@/lib/api";
import { getItem, updateItem, updateSchema } from "@/server/services/hr-requests";

export const GET = route({ need: "hr.manage" }, async ({ user, params }) => {
  const { id } = params as { id: string };
  return { item: await getItem("hr", user, id, true) };
});
export const PATCH = route({ need: "hr.manage", body: updateSchema }, async ({ user, params, body }) => {
  const { id } = params as { id: string };
  return { item: await updateItem("hr", user, id, body) };
});
