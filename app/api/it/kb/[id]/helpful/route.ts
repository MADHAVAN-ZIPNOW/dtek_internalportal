import { route } from "@/lib/api";
import { markHelpful } from "@/server/services/it";

export const POST = route({ need: "requests.raise" }, async ({ params }) => {
  const { id } = params as { id: string };
  return markHelpful(id);
});
