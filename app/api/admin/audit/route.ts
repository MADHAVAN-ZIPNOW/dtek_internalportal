import { route, paging } from "@/lib/api";
import { auditFacets, auditQuery } from "@/server/services/admin";

export const GET = route({ need: "audit.view" }, async ({ query }) => {
  const { take, skip, page, size } = paging(query, 100);
  const [r, facets] = await Promise.all([auditQuery(query, take, skip), auditFacets()]);
  return { ...r, page, size, facets };
});
