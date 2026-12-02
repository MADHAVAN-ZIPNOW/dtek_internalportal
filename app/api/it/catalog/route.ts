import { route } from "@/lib/api";
import { getCatalog } from "@/server/services/it";

export const GET = route({ need: "requests.raise" }, async () => ({ items: await getCatalog() }));
