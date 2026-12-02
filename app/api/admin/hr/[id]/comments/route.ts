import { route } from "@/lib/api";
import { addComment, commentSchema } from "@/server/services/hr-requests";

export const POST = route({ need: "hr.manage", body: commentSchema }, async ({ user, params, body }) => {
  const { id } = params as { id: string };
  return addComment("hr", user, id, body);
});
