import { z } from "zod";
import { route } from "@/lib/api";
import { db } from "@/lib/db";
import { finAudit } from "@/server/services/finance/core";
import { draftFromText } from "@/server/services/finance/ai-invoice";

export const maxDuration = 60;
export const POST = route({ need: "finance.manage", body: z.object({ text: z.string().max(4000) }) }, async ({ user, body }) => {
  const out = await draftFromText(body.text);
  await finAudit(db, user, "invoice.ai_draft", "Invoice", "", `AI draft requested (${body.text.length} characters, model ${out.model})`, { missing: Object.entries(out.flags).filter(([, v]) => v === "missing").map(([k]) => k) });
  return out;
});
