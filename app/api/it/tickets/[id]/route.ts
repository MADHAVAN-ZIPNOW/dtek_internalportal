import { route } from "@/lib/api";
import { getItem } from "@/server/services/hr-requests";

export const GET = route({ need: "requests.raise" }, async ({ user, params }) => {
  const { id } = params as { id: string };
  return { item: await getItem("it", user, id, false) };
});
