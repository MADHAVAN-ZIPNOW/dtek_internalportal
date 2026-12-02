import { route } from "@/lib/api";
import { cancel } from "@/server/services/leave";

export const POST = route<unknown, { id: string }>({ need: "leave.apply" }, async ({ user, params }) => cancel(user, params.id));
