import { z } from "zod";
import { route, audit, HttpError } from "@/lib/api";
import { db } from "@/lib/db";
import { listTypes } from "@/server/services/leave";
import { typeSchema } from "./schema";

export const GET = route({ need: "hr.manage" }, async () => ({ items: await listTypes(true) }));
export const POST = route<z.infer<typeof typeSchema>>({ need: "hr.manage", body: typeSchema }, async ({ user, body }) => {
  const dup = await db.leaveType.findFirst({ where: { OR: [{ name: { equals: body.name, mode: "insensitive" } }, { code: body.code }] } });
  if (dup) throw new HttpError(409, "A leave type with this name or code already exists.", { name: "Already exists." });
  const t = await db.leaveType.create({ data: body });
  await audit(user, "leave.type.create", "LeaveType", t.id, `${t.name} (${t.annualQuota} days)`);
  return t;
});
