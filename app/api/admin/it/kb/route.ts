import { route, audit } from "@/lib/api";
import { db } from "@/lib/db";
import { articleSchema, searchArticles } from "@/server/services/it";

export const GET = route({ need: "it.manage" }, async ({ query }) => ({ items: await searchArticles((query.get("q") ?? "").slice(0, 200), query.get("category"), 200) }));
export const POST = route({ need: "it.manage", body: articleSchema }, async ({ user, body }) => {
  const a = await db.knowledgeArticle.create({ data: body });
  await audit(user, "kb.create", "KnowledgeArticle", a.id, a.title);
  return { item: a };
});
