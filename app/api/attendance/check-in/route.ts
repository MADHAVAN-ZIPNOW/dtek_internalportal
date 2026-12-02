import { z } from "zod";
import { route } from "@/lib/api";
import { checkIn } from "@/server/services/attendance";

export const POST = route({ need: "attendance.self", body: z.object({ wfh: z.boolean().default(false) }) }, async ({ user, body }) => checkIn(user.uid, body.wfh));
