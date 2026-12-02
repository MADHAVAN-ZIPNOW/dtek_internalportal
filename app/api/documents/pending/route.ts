import { route } from "@/lib/api";
import { pendingAcks } from "@/server/services/documents";

export const GET = route({ need: "docs.view" }, async ({ user }) => {
  const items = await pendingAcks(user);
  return { items, count: items.length };
});
