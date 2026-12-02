import { route } from "@/lib/api";
import { pendingAssetRequests } from "@/server/services/it";

export const GET = route({ need: "it.manage" }, async () => ({ items: await pendingAssetRequests() }));
