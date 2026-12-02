import { route } from "@/lib/api";
import { orgOverview } from "@/server/services/admin";

export const GET = route({ need: "employees.manage" }, async () => orgOverview());
