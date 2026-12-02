import { route } from "@/lib/api";
import { team } from "@/server/services/attendance";

export const GET = route({ need: "team.view" }, async ({ user }) => team(user));
