import { route } from "@/lib/api";
import { register, unregister } from "@/server/services/content";

type P = { id: string };
export const POST = route<unknown, P>({}, async ({ user, params }) => register(user, params.id));
export const DELETE = route<unknown, P>({}, async ({ user, params }) => unregister(user, params.id));
