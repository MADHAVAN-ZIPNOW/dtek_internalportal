import { notFound, route } from "@/lib/api";
import { db } from "@/lib/db";

export const GET = route<unknown, { id: string }>({ need: "hr.manage" }, async ({ params }) => {
  const d = await db.attendanceDevice.findUnique({ where: { id: params.id } });
  if (!d) throw notFound("No such machine.");
  const rows = await db.punch.findMany({ where: { deviceId: d.id }, orderBy: { at: "desc" }, take: 40 });
  const users = await db.user.findMany({ where: { id: { in: rows.map((r) => r.userId).filter(Boolean) as string[] } }, select: { id: true, name: true } });
  const name = new Map(users.map((u) => [u.id, u.name]));
  return { items: rows.map((r) => ({ id: r.id, employeeCode: r.employeeCode, name: r.userId ? name.get(r.userId) ?? "" : "", at: r.at, direction: r.direction, known: !!r.userId })) };
});
