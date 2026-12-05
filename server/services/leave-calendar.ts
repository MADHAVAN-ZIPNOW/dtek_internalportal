import { db } from "@/lib/db";
import { badRequest } from "@/lib/api";
import { can } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";
import { fromKey, keyOf, monthKeys, todayKey } from "@/features/leave/dates";

/**
 * Who is on leave in one month, for everyone in the company.
 * Everyone sees APPROVED leave and work from home (name, department, dates, type; never the reason).
 * Managers, HR and Super Admins also see requests that are still PENDING, so they can spot clashes before deciding.
 */
export async function leaveCalendar(user: SessionUser, month?: string) {
  const m = /^(\d{4})-(\d{2})$/.exec(month ?? todayKey().slice(0, 7));
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw badRequest("Choose a month such as 2026-12.");
  const { first, last, days } = monthKeys(Number(m[1]), Number(m[2]));
  const sees = can(user.roles, "approvals.decide") || can(user.roles, "hr.manage");

  const rows = await db.leaveRequest.findMany({
    where: { status: sees ? { in: ["APPROVED", "PENDING"] } : "APPROVED", startDate: { lte: fromKey(last) }, endDate: { gte: fromKey(first) }, user: { status: { not: "INACTIVE" } } },
    include: { leaveType: { select: { name: true, code: true, color: true } }, user: { select: { id: true, name: true, profile: { select: { department: { select: { name: true } } } } } } },
    orderBy: { startDate: "asc" },
  });

  const byUser = new Map<string, { id: string; name: string; department: string; entries: { type: string; code: string; color: string; status: "APPROVED" | "PENDING"; from: string; to: string; half: boolean }[] }>();
  for (const r of rows) {
    const p = byUser.get(r.userId) ?? { id: r.userId, name: r.user.name, department: r.user.profile?.department.name ?? "", entries: [] };
    p.entries.push({ type: r.leaveType.name, code: r.leaveType.code, color: r.leaveType.color, status: r.status as "APPROVED" | "PENDING", from: keyOf(r.startDate), to: keyOf(r.endDate), half: r.halfDay });
    byUser.set(r.userId, p);
  }
  const people = [...byUser.values()].sort((a, b) => a.name.localeCompare(b.name));
  const departments = [...new Set(people.map((p) => p.department).filter(Boolean))].sort();
  return { month: `${m[1]}-${m[2]}`, days, today: todayKey(), canSeePending: sees, departments, people };
}
