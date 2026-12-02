import { z } from "zod";
import { route, HttpError } from "@/lib/api";
import { decideLeave } from "@/server/services/leave";
import { decideRegularization } from "@/server/services/attendance";

const schema = z.object({
  items: z.array(z.object({ kind: z.enum(["LEAVE", "REGULARIZATION"]), id: z.string().min(1) })).min(1, "Select at least one request.").max(50),
  decision: z.enum(["APPROVED", "REJECTED"]), comment: z.string().trim().max(500).default(""),
});

/** Approve or reject one or many requests. Each item is checked on its own: the decider must be the requester's manager (or HR). */
export const POST = route({ need: "approvals.decide", body: schema }, async ({ user, body }) => {
  const results: { kind: string; id: string; ok: boolean; error?: string; status?: number }[] = [];
  for (const it of body.items) {
    try {
      if (it.kind === "LEAVE") await decideLeave(user, it.id, body.decision, body.comment);
      else await decideRegularization(user, it.id, body.decision, body.comment);
      results.push({ ...it, ok: true });
    } catch (e) {
      if (e instanceof HttpError) results.push({ ...it, ok: false, error: e.message, status: e.status });
      else throw e;
    }
  }
  const failed = results.filter((r) => !r.ok);
  if (failed.length === results.length) throw new HttpError(failed[0]!.status ?? 400, failed[0]!.error ?? "Could not complete the request.", body.decision === "REJECTED" && failed[0]!.status === 400 ? { comment: failed[0]!.error ?? "" } : undefined);
  return { results, done: results.length - failed.length, failed: failed.length };
});
