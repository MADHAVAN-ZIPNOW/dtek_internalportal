import { route, paging } from "@/lib/api";
import { directory } from "@/server/services/people";

export const GET = route({ need: "directory.view" }, async ({ user, query }) => {
  const { take, skip, page, size } = paging(query, 60);
  const r = await directory(user, {
    search: query.get("q")?.trim().slice(0, 80) || undefined, departmentId: query.get("departmentId") || undefined,
    locationId: query.get("locationId") || undefined, designationId: query.get("designationId") || undefined, take, skip,
  });
  return { ...r, page, size };
});
