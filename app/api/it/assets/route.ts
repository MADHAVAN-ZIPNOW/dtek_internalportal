import { route } from "@/lib/api";
import { myAssets } from "@/server/services/it";

export const GET = route({ need: "requests.raise" }, async ({ user }) => ({ items: await myAssets(user) }));
