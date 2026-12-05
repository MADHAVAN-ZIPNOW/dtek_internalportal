import { z } from "zod";
import { route, HttpError } from "@/lib/api";
import { ask } from "@/server/services/assistant/chat";
import { begin, end, usage } from "@/server/services/assistant/store";

export const maxDuration = 130;
const body = z.object({
  message: z.string().trim().min(1, "Type a question.").max(2000, "Please keep it under 2000 characters."),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) })).max(16).default([]),
});

export const POST = route({ need: "portal.use", body }, async ({ user, body }) => {
  const gate = begin(user.uid);
  if (!gate.ok) throw new HttpError(429, gate.reason);
  try {
    const answer = await ask(user, body.message, body.history);
    return { answer, ...usage(user.uid) };
  } finally {
    end(user.uid);
  }
});
