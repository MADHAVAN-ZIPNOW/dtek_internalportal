import { route } from "@/lib/api";
import { today } from "@/server/services/attendance";

export const GET = route({ need: "attendance.self" }, async ({ user }) => today(user.uid));
