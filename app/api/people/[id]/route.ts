import { route } from "@/lib/api";
import { profile } from "@/server/services/people";

export const GET = route<unknown, { id: string }>({ need: "directory.view" }, async ({ user, params }) => profile(user, params.id));
