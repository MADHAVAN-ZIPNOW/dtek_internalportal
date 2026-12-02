import { route } from "@/lib/api";
import { dashboard } from "@/server/services/it";

export const GET = route({ need: "it.manage" }, async () => dashboard());
