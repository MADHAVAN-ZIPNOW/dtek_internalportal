import { route } from "@/lib/api";
import { dashboardFor } from "@/server/services/dashboard";

export const GET = route({}, async ({ user }) => dashboardFor(user.uid, user.roles));
