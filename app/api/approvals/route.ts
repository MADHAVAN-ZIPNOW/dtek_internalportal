import { route, reportIds } from "@/lib/api";
import { db } from "@/lib/db";
import { leaveInbox } from "@/server/services/leave";
import { regularizationInbox } from "@/server/services/attendance";
import { keyOf } from "@/features/leave/dates";

export const GET = route({ need: "approvals.decide" }, async ({ user }) => {
  const ids = await reportIds(user.uid);
  const [leave, reg, decisions, regDone] = await Promise.all([
    leaveInbox(user, ids), regularizationInbox(ids),
    db.leaveApproval.findMany({ where: { approverId: user.uid, NOT: { comment: { startsWith: "Auto-approved" } } }, orderBy: { decidedAt: "desc" }, take: 40, include: { leaveRequest: { include: { leaveType: { select: { name: true } }, user: { select: { name: true } } } } } }),
    db.regularizationRequest.findMany({ where: { decidedBy: user.uid }, orderBy: { createdAt: "desc" }, take: 40, include: { user: { select: { name: true } } } }),
  ]);
  const history = [
    ...decisions.map((d) => ({ key: "L" + d.id, kind: "LEAVE" as const, employee: d.leaveRequest.user.name, summary: `${d.leaveRequest.leaveType.name}, ${keyOf(d.leaveRequest.startDate)} to ${keyOf(d.leaveRequest.endDate)} (${d.leaveRequest.days}d)`, decision: d.decision, comment: d.comment, at: d.decidedAt.toISOString() })),
    ...regDone.map((r) => ({ key: "R" + r.id, kind: "REGULARIZATION" as const, employee: r.user.name, summary: `Attendance on ${keyOf(r.date)}, ${r.checkIn} to ${r.checkOut}`, decision: r.status, comment: r.comment, at: r.createdAt.toISOString() })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60);
  return { leave, regularization: reg, history };
});
