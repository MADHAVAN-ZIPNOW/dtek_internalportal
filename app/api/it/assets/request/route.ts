import { route } from "@/lib/api";
import { requestAsset, requestAssetSchema } from "@/server/services/it";

export const POST = route({ need: "requests.raise", body: requestAssetSchema }, async ({ user, body }) => requestAsset(user, body));
