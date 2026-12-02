import { route } from "@/lib/api";
import { searchArticles } from "@/server/services/it";

export const GET = route({ need: "requests.raise" }, async ({ query }) => ({
  items: await searchArticles((query.get("q") ?? "").slice(0, 200), query.get("category"), Math.min(50, Number(query.get("limit")) || 50)),
}));
