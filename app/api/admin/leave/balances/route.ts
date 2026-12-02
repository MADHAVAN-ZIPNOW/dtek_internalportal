import { z } from "zod";
import { route, audit, badRequest } from "@/lib/api";
import { db } from "@/lib/db";
import { adjustBalance, balances } from "@/server/services/leave";

export const GET = route({ need: "hr.manage" }, async ({ query }) => {
  const userId = query.get("userId");
  if (!userId) throw badRequest("Choose an employee.");
  const year = Number(query.get("year")) || new Date().getFullYear();
  const u = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
  if (!u) throw badRequest("Employee not found.");
  return { name: u.name, year, items: await balances(userId, year) };
});

const schema = z.object({ userId: z.string().min(1), leaveTypeId: z.string().min(1), year: z.number().int().min(2000).max(2100), total: z.number().min(0, "Cannot be negative.").max(365), used: z.number().min(0).max(365).optional(), reason: z.string().trim().min(3, "Please note why you are adjusting.").max(200) });
export const PUT = route({ need: "hr.manage", body: schema }, async ({ user, body }) => {
  const before = await db.leaveBalance.findUnique({ where: { userId_leaveTypeId_year: { userId: body.userId, leaveTypeId: body.leaveTypeId, year: body.year } } });
  await adjustBalance(body.userId, body.leaveTypeId, body.year, body.total, body.used);
  await audit(user, "leave.balance.adjust", "LeaveBalance", body.userId, `type ${body.leaveTypeId} ${body.year}: total ${before?.total ?? "new"}->${body.total}${body.used !== undefined ? `, used ${before?.used ?? 0}->${body.used}` : ""}. ${body.reason}`);
  return { ok: true };
});
