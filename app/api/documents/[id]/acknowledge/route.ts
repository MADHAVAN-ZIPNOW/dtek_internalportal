import { route } from "@/lib/api";
import { acknowledge } from "@/server/services/documents";

export const POST = route<unknown, { id: string }>({ need: "docs.view" }, async ({ user, params }) => acknowledge(user, params.id));
