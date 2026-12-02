import { route, audit, notFound } from "@/lib/api";
import { db } from "@/lib/db";
import { articleSchema } from "@/server/services/it";

export const GET = route({ need: "it.manage" }, async ({ params }) => {
  const { id } = params as { id: string };
  const a = await db.knowledgeArticle.findUnique({ where: { id } });
  if (!a) throw notFound("Article not found.");
  return { item: a };
});
export const PATCH = route({ need: "it.manage", body: articleSchema.partial() }, async ({ user, params, body }) => {
  const { id } = params as { id: string };
  if (!(await db.knowledgeArticle.findUnique({ where: { id }, select: { id: true } }))) throw notFound("Article not found.");
  const a = await db.knowledgeArticle.update({ where: { id }, data: { ...body, updatedAt: new Date() } });
  await audit(user, "kb.update", "KnowledgeArticle", id, a.title);
  return { item: a };
});
export const DELETE = route({ need: "it.manage" }, async ({ user, params }) => {
  const { id } = params as { id: string };
  const a = await db.knowledgeArticle.findUnique({ where: { id } });
  if (!a) throw notFound("Article not found.");
  await db.knowledgeArticle.delete({ where: { id } });
  await audit(user, "kb.delete", "KnowledgeArticle", id, a.title);
  return { ok: true };
});
