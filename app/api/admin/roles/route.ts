import { route } from "@/lib/api";
import { rolesOverview } from "@/server/services/admin";

export const GET = route({ need: "roles.manage" }, async () => rolesOverview());
