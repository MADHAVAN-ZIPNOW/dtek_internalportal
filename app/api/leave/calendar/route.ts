import { route } from "@/lib/api";
import { leaveCalendar } from "@/server/services/leave-calendar";

/** Who is on leave in a month (?month=2026-12). Open to every signed-in employee; pending requests are shown to managers and HR only. */
export const GET = route({ need: "leave.apply" }, async ({ user, query }) => leaveCalendar(user, query.get("month") ?? undefined));
