import type { z } from "zod";
import { route, audit, HttpError, notFound } from "@/lib/api";
import { db } from "@/lib/db";
import { typeSchema } from "../schema";

export const PATCH = route<z.infer<typeof typeSchema>, { id: string }>({ need: "hr.manage", body: typeSchema }, async ({ user, body, params }) => {
  const cur = await db.leaveType.findUnique({ where: { id: params.id } });
  if (!cur) throw notFound("Leave type not found.");
  const dup = await db.leaveType.findFirst({ where: { id: { not: params.id }, OR: [{ name: { equals: body.name, mode: "insensitive" } }, { code: body.code }] } });
  if (dup) throw new HttpError(409, "Another leave type already uses this name or code.", { name: "Already exists." });
  const t = await db.leaveType.update({ where: { id: params.id }, data: body });
  await audit(user, "leave.type.update", "LeaveType", t.id, `${cur.name}: quota ${cur.annualQuota}->${t.annualQuota}, active ${cur.active}->${t.active}`);
  return t;
});
