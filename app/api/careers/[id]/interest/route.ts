import { route } from "@/lib/api";
import { expressInterest } from "@/server/services/learning";

export const POST = route<unknown, { id: string }>({}, async ({ user, params }) => expressInterest(user, params.id));
