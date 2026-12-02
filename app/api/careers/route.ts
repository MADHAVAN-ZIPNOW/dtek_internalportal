import { route } from "@/lib/api";
import { openings } from "@/server/services/learning";

export const GET = route({}, async ({ user }) => ({ items: await openings(user) }));
