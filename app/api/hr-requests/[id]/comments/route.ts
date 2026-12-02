import { route } from "@/lib/api";
import { addComment, commentSchema } from "@/server/services/hr-requests";

export const POST = route({ need: "requests.raise", body: commentSchema }, async ({ user, params, body }) => {
  const { id } = params as { id: string };
  return addComment("hr", user, id, { body: body.body, internal: false });
});
