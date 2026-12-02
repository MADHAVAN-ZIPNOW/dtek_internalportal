import { route } from "@/lib/api";
import { catalogue } from "@/server/services/learning";

export const GET = route({}, async ({ user }) => catalogue(user));
