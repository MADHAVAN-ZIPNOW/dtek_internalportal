import { route, audit } from "@/lib/api";
import { db } from "@/lib/db";
import { fromKey } from "@/features/leave/dates";
import { holidaySchema } from "./schema";

export const GET = route({ need: "hr.manage" }, async ({ query }) => {
  const year = Number(query.get("year")) || new Date().getFullYear();
  const rows = await db.holiday.findMany({ where: { date: { gte: fromKey(`${year}-01-01`), lte: fromKey(`${year}-12-31`) } }, orderBy: { date: "asc" }, include: { location: { select: { name: true } } } });
  return { items: rows.map((h) => ({ id: h.id, name: h.name, date: h.date.toISOString().slice(0, 10), optional: h.optional, locationId: h.locationId, location: h.location?.name ?? null })) };
});
export const POST = route({ need: "hr.manage", body: holidaySchema }, async ({ user, body }) => {
  const h = await db.holiday.create({ data: { name: body.name, date: fromKey(body.date), optional: body.optional, locationId: body.locationId || null } });
  await audit(user, "leave.holiday.create", "Holiday", h.id, `${h.name} ${body.date}${body.optional ? " (optional)" : ""}`);
  return { id: h.id };
});
