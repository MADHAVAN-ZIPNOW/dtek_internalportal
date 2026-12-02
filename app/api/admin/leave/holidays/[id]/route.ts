import type { z } from "zod";
import { route, audit, notFound } from "@/lib/api";
import { db } from "@/lib/db";
import { fromKey } from "@/features/leave/dates";
import { holidaySchema } from "../schema";

export const PATCH = route<z.infer<typeof holidaySchema>, { id: string }>({ need: "hr.manage", body: holidaySchema }, async ({ user, body, params }) => {
  const cur = await db.holiday.findUnique({ where: { id: params.id } });
  if (!cur) throw notFound("Holiday not found.");
  await db.holiday.update({ where: { id: params.id }, data: { name: body.name, date: fromKey(body.date), optional: body.optional, locationId: body.locationId || null } });
  await audit(user, "leave.holiday.update", "Holiday", params.id, `${cur.name} -> ${body.name} ${body.date}`);
  return { ok: true };
});
export const DELETE = route<unknown, { id: string }>({ need: "hr.manage" }, async ({ user, params }) => {
  const cur = await db.holiday.findUnique({ where: { id: params.id } });
  if (!cur) throw notFound("Holiday not found.");
  await db.holiday.delete({ where: { id: params.id } });
  await audit(user, "leave.holiday.delete", "Holiday", params.id, cur.name);
  return { ok: true };
});
