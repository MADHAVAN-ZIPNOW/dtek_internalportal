import { route } from "@/lib/api";
import { listItems, staffFor, statsFor } from "@/server/services/hr-requests";

export const GET = route({ need: "hr.manage" }, async () => {
  const [items, stats, staff] = await Promise.all([listItems("hr", {}), statsFor("hr"), staffFor("hr")]);
  return { items, stats, staff };
});
