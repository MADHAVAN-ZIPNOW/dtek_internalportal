import { db } from "@/lib/db";
import { HttpError, badRequest, forbidden, notFound, notify } from "@/lib/api";
import { can } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";
import { eachDay, fromKey, isKey, keyOf, todayKey, workingDays } from "@/features/leave/dates";
import { emailLeaveApplied, emailLeaveDecided } from "./mail-events";

export const WFH_CODE = "WFH";

/* ---------- settings ---------- */
export async function workflowSettings() {
  const rows = await db.systemSetting.findMany({ where: { key: { in: ["workflow.leave.levels", "workflow.leave.autoApproveDays"] } } });
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const levels = Math.min(2, Math.max(1, Number(m["workflow.leave.levels"]) || 1));
  const autoApproveDays = Math.max(0, Number(m["workflow.leave.autoApproveDays"]) || 0);
  return { levels, autoApproveDays };
}

/* ---------- holidays ---------- */
export async function holidaysFor(userId: string | null, year: number) {
  const profile = userId ? await db.employeeProfile.findUnique({ where: { userId }, select: { locationId: true } }) : null;
  const rows = await db.holiday.findMany({
    where: { date: { gte: fromKey(`${year}-01-01`), lte: fromKey(`${year}-12-31`) }, ...(profile ? { OR: [{ locationId: null }, { locationId: profile.locationId }] } : {}) },
    orderBy: { date: "asc" }, include: { location: { select: { name: true } } },
  });
  return rows.map((h) => ({ id: h.id, name: h.name, date: keyOf(h.date), optional: h.optional, locationId: h.locationId, location: h.location?.name ?? null }));
}
export async function holidayKeys(userId: string, a: string, b: string) {
  const profile = await db.employeeProfile.findUnique({ where: { userId }, select: { locationId: true } });
  const rows = await db.holiday.findMany({ where: { optional: false, date: { gte: fromKey(a), lte: fromKey(b) }, OR: [{ locationId: null }, { locationId: profile?.locationId ?? "" }] }, select: { date: true } });
  return new Set(rows.map((r) => keyOf(r.date)));
}

/* ---------- types and balances ---------- */
export const listTypes = (all = false) => db.leaveType.findMany({ where: all ? {} : { active: true }, orderBy: { name: "asc" } });

export async function ensureBalances(userId: string, year: number) {
  const types = await db.leaveType.findMany({ where: { active: true, code: { not: WFH_CODE } } });
  const have = await db.leaveBalance.findMany({ where: { userId, year }, select: { leaveTypeId: true } });
  const haveIds = new Set(have.map((h) => h.leaveTypeId));
  const missing = types.filter((t) => !haveIds.has(t.id));
  if (missing.length) await db.leaveBalance.createMany({ data: missing.map((t) => ({ userId, leaveTypeId: t.id, year, total: t.annualQuota })), skipDuplicates: true });
}

export async function balances(userId: string, year: number) {
  await ensureBalances(userId, year);
  const [rows, pending] = await Promise.all([
    db.leaveBalance.findMany({ where: { userId, year }, include: { leaveType: true }, orderBy: { leaveType: { name: "asc" } } }).then((r) => r.filter((b) => b.leaveType.code !== WFH_CODE)),
    db.leaveRequest.groupBy({ by: ["leaveTypeId"], where: { userId, status: "PENDING", startDate: { gte: fromKey(`${year}-01-01`), lte: fromKey(`${year}-12-31`) } }, _sum: { days: true } }),
  ]);
  const pend = Object.fromEntries(pending.map((p) => [p.leaveTypeId, p._sum.days ?? 0]));
  return rows.map((b) => ({
    id: b.id, leaveTypeId: b.leaveTypeId, name: b.leaveType.name, code: b.leaveType.code, color: b.leaveType.color, active: b.leaveType.active,
    total: b.total, used: b.used, pending: pend[b.leaveTypeId] ?? 0, available: Math.max(0, b.total - b.used - (pend[b.leaveTypeId] ?? 0)),
  })).filter((b) => b.active || b.used > 0);
}

/* ---------- preview / validate ---------- */
type Draft = { leaveTypeId: string; startDate: string; endDate: string; halfDay: boolean };

export async function preview(userId: string, d: Draft) {
  if (!isKey(d.startDate) || !isKey(d.endDate)) throw badRequest("Please choose valid dates.");
  const issues: string[] = [];
  const errors: Record<string, string> = {};
  if (d.endDate < d.startDate) errors.endDate = "End date cannot be before the start date.";
  if (d.startDate.slice(0, 4) !== d.endDate.slice(0, 4)) errors.endDate = "A request must fall within one calendar year. Please split it.";
  if (d.halfDay && d.startDate !== d.endDate) errors.halfDay = "A half day applies to a single date only.";
  const type = await db.leaveType.findUnique({ where: { id: d.leaveTypeId } });
  if (!type || !type.active) errors.leaveTypeId = "Please choose an active leave type.";
  const bad = Object.keys(errors).length > 0;
  const hol = bad ? new Set<string>() : await holidayKeys(userId, d.startDate, d.endDate);
  const days = bad ? 0 : workingDays(d.startDate, d.endDate, hol, d.halfDay);
  if (!bad && days === 0) errors.startDate = "These dates are all weekends or holidays. There is nothing to apply for.";

  const conflicts = bad ? [] : (await db.leaveRequest.findMany({
    where: { userId, status: { in: ["PENDING", "APPROVED"] }, startDate: { lte: fromKey(d.endDate) }, endDate: { gte: fromKey(d.startDate) } },
    include: { leaveType: { select: { name: true } } },
  })).map((c) => ({ id: c.id, type: c.leaveType.name, status: c.status, startDate: keyOf(c.startDate), endDate: keyOf(c.endDate), days: c.days }));
  if (conflicts.length) issues.push(`You already have ${conflicts[0]!.status.toLowerCase()} ${conflicts[0]!.type} from ${conflicts[0]!.startDate} to ${conflicts[0]!.endDate}. Choose different dates or cancel it first.`);

  let available = 0;
  if (type && !bad && type.code !== WFH_CODE) {
    const year = Number(d.startDate.slice(0, 4));
    const b = (await balances(userId, year)).find((x) => x.leaveTypeId === type.id);
    available = b?.available ?? 0;
    if (days > available) issues.push(`Not enough ${type.name} balance: you need ${days} day(s) but ${available} are available.`);
  }
  const ok = Object.keys(errors).length === 0 && issues.length === 0 && days > 0;
  return { days, available, conflicts, errors, issues, requiresAttachment: !!type?.requiresAttachment, isWfh: type?.code === WFH_CODE, ok };
}

/* ---------- apply ---------- */
export async function apply(user: SessionUser, d: Draft & { reason: string; attachmentUrl?: string }) {
  const p = await preview(user.uid, d);
  if (Object.keys(p.errors).length) throw badRequest(Object.values(p.errors)[0]!, p.errors);
  if (p.issues.length) throw new HttpError(409, p.issues[0]!, p.conflicts.length ? { startDate: p.issues[0]! } : undefined);
  const type = (await db.leaveType.findUnique({ where: { id: d.leaveTypeId } }))!;
  if (type.requiresAttachment && !d.attachmentUrl) throw badRequest(`${type.name} needs a supporting document.`, { attachment: "Please attach a document." });

  const wf = await workflowSettings();
  const isWfh = type.code === WFH_CODE;
  const auto = !isWfh && wf.autoApproveDays > 0 && p.days <= wf.autoApproveDays && !type.requiresAttachment;
  const req = await db.leaveRequest.create({
    data: { userId: user.uid, leaveTypeId: type.id, startDate: fromKey(d.startDate), endDate: fromKey(d.endDate), days: p.days, halfDay: d.halfDay, reason: d.reason, attachmentUrl: d.attachmentUrl ?? "", status: auto ? "APPROVED" : "PENDING" },
  });
  if (auto) {
    await db.leaveBalance.update({ where: { userId_leaveTypeId_year: { userId: user.uid, leaveTypeId: type.id, year: Number(d.startDate.slice(0, 4)) } }, data: { used: { increment: p.days } } });
    await db.leaveApproval.create({ data: { leaveRequestId: req.id, approverId: user.uid, decision: "APPROVED", comment: `Auto-approved (policy: up to ${wf.autoApproveDays} day(s)).` } });
    void emailLeaveApplied({ employeeId: user.uid, kind: "LEAVE", leaveTypeName: type.name, start: fromKey(d.startDate), end: fromKey(d.endDate), days: p.days, reason: d.reason });
    await notify(user.uid, `${type.name} auto-approved`, `${d.startDate} to ${d.endDate} (${p.days} day${p.days === 1 ? "" : "s"})`, "/leave", "success");
    return { id: req.id, status: "APPROVED" as const };
  }
  void emailLeaveApplied({ employeeId: user.uid, kind: isWfh ? "WFH" : "LEAVE", leaveTypeName: type.name, start: fromKey(d.startDate), end: fromKey(d.endDate), days: p.days, reason: d.reason });
  const me = await db.employeeProfile.findUnique({ where: { userId: user.uid }, include: { manager: { select: { userId: true } } } });
  if (me?.manager) await notify(me.manager.userId, `${user.name} requested ${type.name}`, `${d.startDate} to ${d.endDate} (${p.days} day${p.days === 1 ? "" : "s"})`, "/approvals", "approval");
  return { id: req.id, status: "PENDING" as const };
}

/* ---------- list / timeline ---------- */
export async function myRequests(userId: string) {
  const rows = await db.leaveRequest.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, include: { leaveType: true, approvals: { include: { approver: { select: { name: true } } }, orderBy: { decidedAt: "asc" } } } });
  return rows.map((r) => ({
    id: r.id, type: r.leaveType.name, color: r.leaveType.color, startDate: keyOf(r.startDate), endDate: keyOf(r.endDate), days: r.days, halfDay: r.halfDay, reason: r.reason,
    attachmentUrl: r.attachmentUrl, status: r.status, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(),
    approvals: r.approvals.map((a) => ({ id: a.id, approver: a.approver.name, decision: a.decision, comment: a.comment, decidedAt: a.decidedAt.toISOString() })),
  }));
}

/* ---------- cancel ---------- */
export async function cancel(user: SessionUser, id: string) {
  const r = await db.leaveRequest.findUnique({ where: { id }, include: { leaveType: { select: { code: true } } } });
  if (!r || r.userId !== user.uid) throw notFound("Leave request not found.");
  if (r.status === "CANCELLED" || r.status === "REJECTED") throw badRequest("This request is already closed.");
  if (r.status === "APPROVED" && keyOf(r.startDate) <= todayKey()) throw badRequest("Leave that has already started cannot be cancelled. Ask HR for help.");
  await db.$transaction(async (tx) => {
    await tx.leaveRequest.update({ where: { id }, data: { status: "CANCELLED" } });
    if (r.status === "APPROVED" && r.leaveType.code === WFH_CODE) await tx.attendance.deleteMany({ where: { userId: r.userId, kind: "WFH", checkIn: null, date: { gte: r.startDate, lte: r.endDate } } });
    else if (r.status === "APPROVED") await tx.leaveBalance.updateMany({ where: { userId: r.userId, leaveTypeId: r.leaveTypeId, year: r.startDate.getUTCFullYear() }, data: { used: { decrement: r.days } } });
  });
  if (r.status === "APPROVED") {
    const me = await db.employeeProfile.findUnique({ where: { userId: user.uid }, include: { manager: { select: { userId: true } } } });
    if (me?.manager) await notify(me.manager.userId, `${user.name} cancelled approved leave`, `${keyOf(r.startDate)} to ${keyOf(r.endDate)}`, "/team");
  }
  return { ok: true };
}

/* ---------- decisions ---------- */
export async function canDecideFor(user: SessionUser, requesterId: string) {
  if (requesterId === user.uid) return false;
  if (can(user.roles, "hr.manage")) return true;
  if (!can(user.roles, "approvals.decide")) return false;
  const req = await db.employeeProfile.findUnique({ where: { userId: requesterId }, include: { manager: { select: { userId: true } } } });
  return req?.manager?.userId === user.uid;
}

export async function decideLeave(user: SessionUser, id: string, decision: "APPROVED" | "REJECTED", comment: string) {
  const r = await db.leaveRequest.findUnique({ where: { id }, include: { leaveType: true, approvals: true } });
  if (!r) throw notFound("Leave request not found.");
  if (!(await canDecideFor(user, r.userId))) throw forbidden("Only the employee's manager or HR can decide this request.");
  if (r.status !== "PENDING") throw new HttpError(409, `This request was already ${r.status.toLowerCase()}.`);
  if (decision === "REJECTED" && !comment.trim()) throw badRequest("Please give a reason when rejecting.", { comment: "A reason is required." });
  const wf = await workflowSettings();
  const l1Done = r.approvals.some((a) => a.decision === "APPROVED");
  const isHr = can(user.roles, "hr.manage");
  const finalStep = decision === "REJECTED" || wf.levels < 2 || l1Done || isHr;
  const year = r.startDate.getUTCFullYear();

  await db.$transaction(async (tx) => {
    await tx.leaveApproval.create({ data: { leaveRequestId: id, approverId: user.uid, decision, comment } });
    if (!finalStep) return;
    await tx.leaveRequest.update({ where: { id }, data: { status: decision } });
    if (decision === "APPROVED" && r.leaveType.code === WFH_CODE) {
      const hol = await holidayKeys(r.userId, keyOf(r.startDate), keyOf(r.endDate));
      for (const k of eachDay(keyOf(r.startDate), keyOf(r.endDate))) {
        const dow = fromKey(k).getUTCDay();
        if (dow === 0 || dow === 6 || hol.has(k)) continue;
        const where = { userId_date: { userId: r.userId, date: fromKey(k) } };
        const ex = await tx.attendance.findUnique({ where });
        if (ex?.checkIn) continue;
        await tx.attendance.upsert({ where, create: { userId: r.userId, date: fromKey(k), kind: "WFH", note: "Approved work from home" }, update: { kind: "WFH", note: "Approved work from home" } });
      }
    } else if (decision === "APPROVED") {
      const bal = await tx.leaveBalance.findUnique({ where: { userId_leaveTypeId_year: { userId: r.userId, leaveTypeId: r.leaveTypeId, year } } });
      if (!bal) await tx.leaveBalance.create({ data: { userId: r.userId, leaveTypeId: r.leaveTypeId, year, total: r.leaveType.annualQuota, used: r.days } });
      else await tx.leaveBalance.update({ where: { id: bal.id }, data: { used: { increment: r.days } } });
    }
  });
  const range = `${keyOf(r.startDate)} to ${keyOf(r.endDate)}`;
  const kind = r.leaveType.code === WFH_CODE ? "WFH" : "LEAVE";
  if (finalStep) void emailLeaveDecided({ employeeId: r.userId, kind, approved: decision === "APPROVED", start: r.startDate, end: r.endDate, byName: user.name, comment: comment || undefined });
  if (finalStep) await notify(r.userId, `Your ${r.leaveType.name} was ${decision.toLowerCase()}`, `${range}${comment ? `. ${user.name}: ${comment}` : ""}`, "/leave", decision === "APPROVED" ? "success" : "warning");
  else {
    const hr = await db.userRole.findMany({ where: { role: { key: "HR_ADMIN" } }, select: { userId: true } });
    await Promise.all(hr.map((h) => notify(h.userId, "Leave needs final HR approval", `${range}, approved by ${user.name}`, "/approvals", "approval")));
    await notify(r.userId, `Your ${r.leaveType.name} was approved by your manager`, "It now awaits final HR approval.", "/leave");
  }
  return { status: finalStep ? decision : "PENDING" };
}

/** Pending leave this user may decide: direct reports (plus, for HR, requests awaiting the second level). */
export async function leaveInbox(user: SessionUser, ids: string[]) {
  const wf = await workflowSettings();
  const isHr = can(user.roles, "hr.manage");
  const rows = await db.leaveRequest.findMany({
    where: { status: "PENDING", userId: { not: user.uid }, OR: [{ userId: { in: ids } }, ...(isHr && wf.levels >= 2 ? [{ approvals: { some: { decision: "APPROVED" as const } } }] : [])] },
    orderBy: { createdAt: "asc" },
    include: { leaveType: true, user: { select: { name: true, profile: { select: { photoUrl: true, designation: { select: { title: true } } } } } }, approvals: true },
  });
  return rows.map((r) => ({
    kind: "LEAVE" as const, id: r.id, employee: r.user.name, photoUrl: r.user.profile?.photoUrl ?? "", designation: r.user.profile?.designation.title ?? "", type: r.leaveType.code === WFH_CODE ? "Work from home" : r.leaveType.name, color: r.leaveType.color,
    startDate: keyOf(r.startDate), endDate: keyOf(r.endDate), days: r.days, halfDay: r.halfDay, reason: r.reason, attachmentUrl: r.attachmentUrl, createdAt: r.createdAt.toISOString(),
    stage: r.approvals.some((a) => a.decision === "APPROVED") ? "Awaiting HR (final)" : "Awaiting manager",
  }));
}

/* ---------- HR administration ---------- */
export async function adjustBalance(userId: string, leaveTypeId: string, year: number, total: number, used?: number) {
  const exists = await db.leaveBalance.findUnique({ where: { userId_leaveTypeId_year: { userId, leaveTypeId, year } } });
  if (used !== undefined && used > total) throw badRequest("Used days cannot exceed the total.", { used: "Cannot exceed total." });
  if (exists && exists.used > total && used === undefined) throw badRequest(`Total cannot be below the ${exists.used} day(s) already used.`, { total: "Below days already used." });
  if (!exists) return db.leaveBalance.create({ data: { userId, leaveTypeId, year, total, used: used ?? 0 } });
  return db.leaveBalance.update({ where: { id: exists.id }, data: { total, ...(used !== undefined ? { used } : {}) } });
}

export async function saveSettings(d: { levels: number; autoApproveDays: number }) {
  await db.systemSetting.upsert({ where: { key: "workflow.leave.levels" }, create: { key: "workflow.leave.levels", value: String(d.levels) }, update: { value: String(d.levels) } });
  await db.systemSetting.upsert({ where: { key: "workflow.leave.autoApproveDays" }, create: { key: "workflow.leave.autoApproveDays", value: String(d.autoApproveDays) }, update: { value: String(d.autoApproveDays) } });
}
