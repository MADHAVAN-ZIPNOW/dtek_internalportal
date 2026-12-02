import { route } from "@/lib/api";
import { checkOut } from "@/server/services/attendance";

export const POST = route({ need: "attendance.self" }, async ({ user }) => checkOut(user.uid));
