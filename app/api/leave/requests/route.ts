import { z } from "zod";
import { route } from "@/lib/api";
import { apply, myRequests } from "@/server/services/leave";

const date = (m: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, m);
const schema = z.object({
  leaveTypeId: z.string().min(1, "Choose a leave type."), startDate: date("Choose a start date."), endDate: date("Choose an end date."),
  halfDay: z.boolean().default(false), reason: z.string().trim().min(5, "Please give a short reason (at least 5 characters).").max(500),
  attachmentUrl: z.string().max(500).optional(),
});

export const GET = route({ need: "leave.apply" }, async ({ user }) => ({ items: await myRequests(user.uid) }));
export const POST = route({ need: "leave.apply", body: schema }, async ({ user, body }) => apply(user, body));
