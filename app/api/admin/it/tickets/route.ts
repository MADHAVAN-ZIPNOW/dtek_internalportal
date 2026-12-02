import { route } from "@/lib/api";
import { listItems, staffFor, statsFor } from "@/server/services/hr-requests";

export const GET = route({ need: "it.manage" }, async () => {
  const [items, stats, staff] = await Promise.all([listItems("it", {}), statsFor("it"), staffFor("it")]);
  return { items, stats, staff };
});
