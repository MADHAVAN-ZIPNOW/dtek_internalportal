import { route } from "@/lib/api";
import { createItem, listItems, raiseSchema, HR_CATEGORIES } from "@/server/services/hr-requests";

const schema = raiseSchema(HR_CATEGORIES);
export const GET = route({ need: "requests.raise" }, async ({ user }) => ({ items: await listItems("hr", { requesterId: user.uid }) }));
export const POST = route({ need: "requests.raise", body: schema }, async ({ user, body }) => ({ item: await createItem("hr", user, body) }));
