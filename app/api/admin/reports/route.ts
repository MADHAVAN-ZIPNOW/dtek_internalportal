import { route } from "@/lib/api";
import { reports } from "@/server/services/admin";

export const GET = route({ need: "reports.view" }, async ({ user }) => reports(user));
