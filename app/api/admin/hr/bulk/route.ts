import { route } from "@/lib/api";
import { bulkSchema, bulkUpdate } from "@/server/services/hr-requests";

export const POST = route({ need: "hr.manage", body: bulkSchema }, async ({ user, body }) => bulkUpdate("hr", user, body));
