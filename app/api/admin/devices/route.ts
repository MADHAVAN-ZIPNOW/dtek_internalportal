import { z } from "zod";
import { audit, badRequest, route } from "@/lib/api";
import { db } from "@/lib/db";
import { hashKey, newKey } from "@/server/services/devices";

const create = z.object({
  name: z.string().trim().min(2, "Give the machine a name.").max(60),
  vendor: z.string().trim().max(40).default(""),
  serial: z.string().trim().min(3, "Enter the serial number printed on the machine.").max(60),
  location: z.string().trim().max(80).default(""),
});

export const GET = route({ need: "hr.manage" }, async () => {
  const since = new Date(Date.now() - 24 * 3_600_000);
  const week = new Date(Date.now() - 7 * 24 * 3_600_000);
  const [devices, today, unknown] = await Promise.all([
    db.attendanceDevice.findMany({ orderBy: { createdAt: "desc" } }),
    db.punch.groupBy({ by: ["deviceId"], where: { at: { gte: since } }, _count: true }),
    db.punch.findMany({ where: { userId: null, at: { gte: week } }, distinct: ["employeeCode"], select: { employeeCode: true, deviceId: true }, take: 20 }),
  ]);
  const counts = new Map(today.map((t) => [t.deviceId, t._count]));
  return {
    devices: devices.map((d) => ({ id: d.id, name: d.name, vendor: d.vendor, serial: d.serial, location: d.location, active: d.active, lastSeenAt: d.lastSeenAt, punches24h: counts.get(d.id) ?? 0 })),
    unknownCodes: unknown.map((u) => u.employeeCode),
  };
});

export const POST = route({ need: "hr.manage", body: create }, async ({ user, body }) => {
  if (await db.attendanceDevice.findUnique({ where: { serial: body.serial } })) throw badRequest("A machine with this serial number is already registered.", { serial: "Already registered." });
  const key = newKey();
  const d = await db.attendanceDevice.create({ data: { ...body, keyHash: hashKey(key) } });
  await audit(user, "device.create", "AttendanceDevice", d.id, `Registered ${d.name} (${d.serial})`);
  return { id: d.id, key };   // the key is shown once; only its hash is stored
});
