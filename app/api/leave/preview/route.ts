import { z } from "zod";
import { route } from "@/lib/api";
import { preview } from "@/server/services/leave";

const draft = z.object({ leaveTypeId: z.string().min(1, "Choose a leave type."), startDate: z.string(), endDate: z.string(), halfDay: z.boolean().default(false) });
export const POST = route({ need: "leave.apply", body: draft }, async ({ user, body }) => preview(user.uid, body));
