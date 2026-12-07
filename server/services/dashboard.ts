import { today as attendanceToday } from "./attendance";
import { db } from "@/lib/db";
import { can, type RoleKey } from "@/lib/rbac";
import { fromKey, todayKey } from "@/features/leave/dates";
import { reportIds } from "@/lib/api";

/** Everything the signed-in person's dashboard shows, in one round trip. Only their own data (plus their team's pending approvals for managers). */
export async function dashboardFor(userId: string, roles: RoleKey[]) {
  const now = new Date();
  // attendance rows are saved under the Indian-time date (see attendance.ts), so "today" and "this month" must use the same date, not the server's local midnight
  const key = todayKey(now);
  const today = fromKey(key);
  const year = Number(key.slice(0, 4));
  const monthStart = fromKey(`${key.slice(0, 8)}01`);
  const isManager = can(roles, "approvals.decide");
  const team = isManager ? await reportIds(userId) : [];

  const [me, balances, pendingByType, todayRow, month, holidays, events, announcements, docs, openTickets, openRequests, mustAck, pendingLeave, pendingReg, ackDone, dayInfo] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, include: { profile: { include: { department: true, designation: true, location: true, manager: { include: { user: { select: { name: true, id: true } } } } } } } }),
    db.leaveBalance.findMany({ where: { userId, year }, include: { leaveType: true }, orderBy: { leaveType: { name: "asc" } } }),
    db.leaveRequest.groupBy({ by: ["leaveTypeId"], where: { userId, status: "PENDING" }, _sum: { days: true } }),
    db.attendance.findUnique({ where: { userId_date: { userId, date: today } } }),
    db.attendance.findMany({ where: { userId, date: { gte: monthStart, lte: today } } }),
    db.holiday.findMany({ where: { date: { gte: today } }, orderBy: { date: "asc" }, take: 4 }),
    db.event.findMany({ where: { startsAt: { gte: now } }, orderBy: { startsAt: "asc" }, take: 4, include: { registrations: { where: { userId }, select: { id: true } }, _count: { select: { registrations: true } } } }),
    db.announcement.findMany({ where: { publishAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, orderBy: [{ pinned: "desc" }, { publishAt: "desc" }], take: 40 }),
    db.document.findMany({ orderBy: { updatedAt: "desc" }, take: 60, include: { category: true } }),
    db.iTTicket.count({ where: { requesterId: userId, status: { in: ["OPEN", "IN_PROGRESS", "ON_HOLD"] } } }),
    db.hRRequest.count({ where: { requesterId: userId, status: { in: ["OPEN", "IN_PROGRESS", "ON_HOLD"] } } }),
    db.document.findMany({ where: { mandatory: true }, select: { id: true, version: true, audience: true } }),
    isManager ? db.leaveRequest.findMany({ where: { userId: { in: team }, status: "PENDING" }, include: { user: { select: { name: true } }, leaveType: true }, orderBy: { createdAt: "asc" }, take: 5 }) : Promise.resolve([]),
    isManager ? db.regularizationRequest.count({ where: { userId: { in: team }, status: "PENDING" } }) : Promise.resolve(0),
    db.documentAcknowledgement.findMany({ where: { userId }, select: { documentId: true, version: true } }),
    attendanceToday(userId),
  ]);

  const visible = (aud: string[]) => !aud.length || aud.some((r) => roles.includes(r as RoleKey)) || roles.includes("SUPER_ADMIN") || (roles.includes("HR_ADMIN") && can(roles, "content.manage"));
  const pending = new Map(pendingByType.map((p) => [p.leaveTypeId, p._sum.days ?? 0]));
  const present = month.filter((m) => m.kind === "PRESENT" || m.kind === "WFH").length;
  const hours = month.filter((m) => m.checkIn && m.checkOut).map((m) => (m.checkOut!.getTime() - m.checkIn!.getTime()) / 3_600_000);
  const acked = new Set(ackDone.map((a) => `${a.documentId}:${a.version}`));
  return {
    me: me && { id: me.id, name: me.name, designation: me.profile?.designation.title ?? "", department: me.profile?.department.name ?? "", location: me.profile?.location.name ?? "", manager: me.profile?.manager?.user ?? null, employeeCode: me.profile?.employeeCode ?? "" },
    balances: balances.map((b) => ({ id: b.id, type: b.leaveType.name, code: b.leaveType.code, color: b.leaveType.color, total: b.total, used: b.used, left: b.total - b.used - (pending.get(b.leaveTypeId) ?? 0) })),
    attendance: { dayOff: dayInfo.onLeave ? `On approved leave: ${dayInfo.onLeave}` : dayInfo.holiday ? `Holiday: ${dayInfo.holiday}` : dayInfo.weekend ? "Weekend" : null, today: todayRow ? { kind: todayRow.kind, checkIn: todayRow.checkIn, checkOut: todayRow.checkOut } : null, daysPresent: present, avgHours: hours.length ? Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10 : 0 },
    holidays: holidays.map((h) => ({ id: h.id, name: h.name, date: h.date, optional: h.optional })),
    events: events.map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt, location: e.location, optional: e.optional, registered: e.registrations.length > 0, going: e._count.registrations })),
    announcements: announcements.filter((a) => visible(a.audience)).slice(0, 6).map((a) => ({ id: a.id, title: a.title, body: a.body, imageUrl: a.imageUrl, pinned: a.pinned, featured: a.featured, publishAt: a.publishAt })),
    documents: docs.filter((d) => visible(d.audience)).slice(0, 5).map((d) => ({ id: d.id, title: d.title, category: d.category.name, updatedAt: d.updatedAt, mandatory: d.mandatory, version: d.version })),
    mustAcknowledge: mustAck.filter((d) => visible(d.audience) && !acked.has(`${d.id}:${d.version}`)).length,
    openTickets, openRequests,
    approvals: isManager ? { leave: pendingLeave.map((l) => ({ id: l.id, name: l.user.name, type: l.leaveType.name, startDate: l.startDate, endDate: l.endDate, days: l.days })), regularizations: pendingReg } : null,
    can: { itAdmin: can(roles, "it.manage"), hrAdmin: can(roles, "hr.manage") },
  };
}
