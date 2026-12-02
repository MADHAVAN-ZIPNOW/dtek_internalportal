import { route } from "@/lib/api";
import { meta } from "@/server/services/people";

export const GET = route({ need: "directory.view" }, async () => meta());
