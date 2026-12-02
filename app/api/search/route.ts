import { route } from "@/lib/api";
import { globalSearch } from "@/server/services/search";

export const GET = route({}, async ({ user, query }) => globalSearch(user, query.get("q") ?? "", Math.min(20, Number(query.get("per")) || 5)));
