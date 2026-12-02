import { route } from "@/lib/api";
import { getEvent } from "@/server/services/content";

export const GET = route<unknown, { id: string }>({}, async ({ user, params }) => getEvent(user, params.id));
