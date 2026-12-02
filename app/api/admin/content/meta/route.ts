import { route } from "@/lib/api";
import { db } from "@/lib/db";

/** Lookups for the content forms: departments (announcement targeting) and document categories. */
export const GET = route({ need: "content.manage" }, async () => {
  const [departments, categories] = await Promise.all([db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }), db.documentCategory.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, slug: true } })]);
  return { departments, categories };
});
