import { route } from "@/lib/api";
import { listEvents } from "@/server/services/content";

/** ?upcoming=1&limit=n for the dashboard; ?month=YYYY-MM for the calendar grid. */
export const GET = route({}, async ({ user, query }) => listEvents(user, query));
