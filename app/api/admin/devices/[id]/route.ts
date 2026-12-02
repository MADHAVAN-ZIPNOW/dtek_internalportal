import { z } from "zod";
import { audit, notFound, route } from "@/lib/api";
import { db } from "@/lib/db";
import { hashKey, newKey } from "@/server/services/devices";

const patch = z.object({ active: z.boolean().optional(), rotateKey: z.boolean().optional(), name: z.string().trim().min(2).max(60).optional(), location: z.string().trim().max(80).optional() });

export const PATCH = route<z.infer<typeof patch>, { id: string }>({ need: "hr.manage", body: patch }, async ({ user, params, body }) => {
  const d = await db.attendanceDevice.findUnique({ where: { id: params.id } });
  if (!d) throw notFound("No such machine.");
  const key = body.rotateKey ? newKey() : undefined;
  await db.attendanceDevice.update({ where: { id: d.id }, data: { active: body.active, name: body.name, location: body.location, keyHash: key ? hashKey(key) : undefined } });
  await audit(user, body.rotateKey ? "device.rotate-key" : "device.update", "AttendanceDevice", d.id, d.name);
  return { ok: true, key };
});

export const DELETE = route<unknown, { id: string }>({ need: "hr.manage" }, async ({ user, params }) => {
  const d = await db.attendanceDevice.findUnique({ where: { id: params.id } });
  if (!d) throw notFound("No such machine.");
  await db.attendanceDevice.delete({ where: { id: d.id } });
  await audit(user, "device.delete", "AttendanceDevice", d.id, d.name);
  return { ok: true };
});
