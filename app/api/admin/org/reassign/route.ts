import { route } from "@/lib/api";
import { reassignInput, reassignReports } from "@/server/services/admin";

export const POST = route({ need: "employees.manage", body: reassignInput }, async ({ user, body }) => reassignReports(user, body.fromUserId, body.toUserId));
