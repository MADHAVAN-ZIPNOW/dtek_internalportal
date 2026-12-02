import { route } from "@/lib/api";
import { requestReturn } from "@/server/services/it";

export const POST = route({ need: "requests.raise" }, async ({ user, params }) => {
  const { id } = params as { id: string };
  return requestReturn(user, id);
});
