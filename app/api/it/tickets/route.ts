import { route } from "@/lib/api";
import { createItem, listItems, raiseSchema, IT_CATEGORIES } from "@/server/services/hr-requests";

const schema = raiseSchema(IT_CATEGORIES);
export const GET = route({ need: "requests.raise" }, async ({ user }) => ({ items: await listItems("it", { requesterId: user.uid }) }));
export const POST = route({ need: "requests.raise", body: schema }, async ({ user, body }) => ({ item: await createItem("it", user, body) }));
