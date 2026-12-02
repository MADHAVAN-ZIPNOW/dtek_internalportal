import { z } from "zod";
import { route } from "@/lib/api";
import { myRegularizations, requestRegularization } from "@/server/services/attendance";

const schema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."), checkIn: z.string().regex(/^\d{2}:\d{2}$/, "Enter check-in time."), checkOut: z.string().regex(/^\d{2}:\d{2}$/, "Enter check-out time."),
  reason: z.string().trim().min(5, "Please explain what happened (at least 5 characters).").max(400),
});
export const GET = route({ need: "attendance.self" }, async ({ user }) => ({ items: await myRegularizations(user.uid) }));
export const POST = route({ need: "attendance.self", body: schema }, async ({ user, body }) => requestRegularization(user, body));
