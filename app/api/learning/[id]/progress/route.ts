import { route } from "@/lib/api";
import { progressInput, setProgress } from "@/server/services/learning";

export const PUT = route<import("zod").infer<typeof progressInput>, { id: string }>({ body: progressInput }, async ({ user, params, body }) => setProgress(user, params.id, body.percent));
