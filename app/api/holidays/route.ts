import { route } from "@/lib/api";
import { holidaysFor } from "@/server/services/leave";

export const GET = route({ need: "portal.use" }, async ({ user, query }) => {
  const year = Math.min(2100, Math.max(2000, Number(query.get("year")) || new Date().getFullYear()));
  return { year, items: await holidaysFor(user.uid, year) };
});
