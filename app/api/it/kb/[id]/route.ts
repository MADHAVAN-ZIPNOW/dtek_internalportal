import { route } from "@/lib/api";
import { readArticle } from "@/server/services/it";

export const GET = route({ need: "requests.raise" }, async ({ params }) => {
  const { id } = params as { id: string };
  return { item: await readArticle(id) };
});
