import { db } from "@/lib/db";
import { HttpError, badRequest, forbidden, notFound, notify } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { canDecideFor } from "./leave";
import { reportIds } from "@/lib/api";
import { eachDay, fromKey, isKey, isWeekend, keyOf, monthKeys, todayKey } from "@/features/leave/dates";

export type DayStatus = "PRESENT" | "WFH" | "LEAVE" | "HOLIDAY" | "ABSENT" | "HALF_DAY" | "WEEKEND" | "FUTURE";
const hoursBetween = (a: Date | null, b: Date | null) => (a && b ? Math.max(0, Math.round(((b.getTime() - a.getTime()) / 36e5) * 100) / 100) : 0);

/* ---------- today ---------- */
export async function today(userId: string) {
  const key = todayKey();
  const [rec, onLeave, hol] = await Promise.all([
    db.attendance.findUnique({ where: { userId_date: { userId, date: fromKey(key) } } }),
    db.leaveRequest.findFirst({ where: { userId, status: "APPROVED", leaveType: { code: { not: "WFH" } }, startDate: { lte: fromKey(key) }, endDate: { gte: fromKey(key) } }, include: { leaveType: { select: { name: true } } } }),
    db.holiday.findFirst({ where: { date: fromKey(key), optional: false } }),
  ]);
  return {
    date: key, serverTime: new Date().toISOString(),
    record: rec ? { kind: rec.kind, checkIn: rec.checkIn?.toISOString() ?? null, checkOut: rec.checkOut?.toISOString() ?? null, hours: hoursBetween(rec.checkIn, rec.checkOut) } : null,
    onLeave: onLeave ? onLeave.leaveType.name : null, holiday: hol?.name ?? null, weekend: isWeekend(key),
  };
}

export async function checkIn(userId: string, wfh: boolean) {
  const key = todayKey();
  const where = { userId_date: { userId, date: fromKey(key) } };
  const ex = await db.attendance.findUnique({ where });
  if (ex?.checkIn) throw new HttpError(409, "You have already checked in today.");
  const leave = await db.leaveRequest.findFirst({ where: { userId, status: "APPROVED", halfDay: false, leaveType: { code: { not: "WFH" } }, startDate: { lte: fromKey(key) }, endDate: { gte: fromKey(key) } } });
  if (leave) throw badRequest("You are on approved leave today. Cancel the leave first if you are working.");
  const data = { checkIn: new Date(), checkOut: null, kind: wfh ? ("WFH" as const) : ("PRESENT" as const), note: "" };
  await db.attendance.upsert({ where, create: { userId, date: fromKey(key), ...data }, update: data });
  return today(userId);
}

export async function checkOut(userId: string) {
  const key = todayKey();
  const where = { userId_date: { userId, date: fromKey(key) } };
  const ex = await db.attendance.findUnique({ where });
  if (!ex?.checkIn) throw badRequest("Please check in first.");
  if (ex.checkOut) throw new HttpError(409, "You have already checked out today.");
  const now = new Date();
  const hrs = hoursBetween(ex.checkIn, now);
  await db.attendance.update({ where, data: { checkOut: now, kind: hrs < 4.5 && ex.kind === "PRESENT" ? "HALF_DAY" : ex.kind } });
  return today(userId);
}

/* ---------- month view ---------- */
export async function month(userId: string, year: number, m: number) {
  const { first, last, days } = monthKeys(year, m);
  const [recs, leaves, hols] = await Promise.all([
    db.attendance.findMany({ where: { userId, date: { gte: fromKey(first), lte: fromKey(last) } } }),
    db.leaveRequest.findMany({ where: { userId, status: "APPROVED", startDate: { lte: fromKey(last) }, endDate: { gte: fromKey(first) } }, include: { leaveType: { select: { name: true, code: true } } } }),
    db.holiday.findMany({ where: { date: { gte: fromKey(first), lte: fromKey(last) } } }),
  ]);
  const holMap = new Map(hols.filter((h) => !h.optional).map((h) => [keyOf(h.date), h.name]));
  const recMap = new Map(recs.map((r) => [keyOf(r.date), r]));
  const leaveMap = new Map<string, { name: string; half: boolean; wfh: boolean }>();
  for (const l of leaves) for (const k of eachDay(keyOf(l.startDate), keyOf(l.endDate))) leaveMap.set(k, { name: l.leaveType.name, half: l.halfDay, wfh: l.leaveType.code === "WFH" });
  const t = todayKey();

  const out = days.map((date) => {
    const r = recMap.get(date);
    const lv = leaveMap.get(date);
    let status: DayStatus; let note = r?.note ?? "";
    if (r && (r.kind === "PRESENT" || r.kind === "WFH" || r.kind === "HALF_DAY") && r.checkIn) status = r.kind;
    else if ((lv?.wfh || r?.kind === "WFH") && !holMap.has(date)) { status = "WFH"; note = note || "Approved work from home"; }
    else if (lv) { status = lv.half ? "HALF_DAY" : "LEAVE"; note = lv.name; }
    else if (r && r.kind === "LEAVE") { status = "LEAVE"; }
    else if (holMap.has(date) || r?.kind === "HOLIDAY") { status = "HOLIDAY"; note = holMap.get(date) ?? note; }
    else if (isWeekend(date)) status = "WEEKEND";
    else if (date > t) status = "FUTURE";
    else if (date === t) status = "FUTURE";
    else status = r?.kind === "ABSENT" || !r ? "ABSENT" : r.kind;
    return { date, status, checkIn: r?.checkIn?.toISOString() ?? null, checkOut: r?.checkOut?.toISOString() ?? null, hours: hoursBetween(r?.checkIn ?? null, r?.checkOut ?? null), note };
  });
  const count = (s: DayStatus) => out.filter((d) => d.status === s).length;
  const worked = out.filter((d) => d.hours > 0);
  const summary = {
    present: count("PRESENT") + count("HALF_DAY") * 0.5, wfh: count("WFH"), leave: count("LEAVE") + out.filter((d) => d.status === "HALF_DAY" && leaveMap.has(d.date) && !leaveMap.get(d.date)!.wfh).length * 0.5,
    halfDay: count("HALF_DAY"), absent: count("ABSENT"), holidays: count("HOLIDAY"),
    avgHours: worked.length ? Math.round((worked.reduce((s, d) => s + d.hours, 0) / worked.length) * 10) / 10 : 0,
  };
  return { year, month: m, days: out, summary };
}

/* ---------- regularization ---------- */
const hm = /^([01]\d|2[0-3]):[0-5]\d$/;
export async function myRegularizations(userId: string) {
  const rows = await db.regularizationRequest.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50 });
  const deciders = await db.user.findMany({ where: { id: { in: rows.map((r) => r.decidedBy).filter(Boolean) as string[] } }, select: { id: true, name: true } });
  const nm = Object.fromEntries(deciders.map((d) => [d.id, d.name]));
  return rows.map((r) => ({ id: r.id, date: keyOf(r.date), checkIn: r.checkIn, checkOut: r.checkOut, reason: r.reason, status: r.status, comment: r.comment, decidedBy: r.decidedBy ? nm[r.decidedBy] ?? "" : "", createdAt: r.createdAt.toISOString() }));
}

export async function requestRegularization(user: SessionUser, d: { date: string; checkIn: string; checkOut: string; reason: string }) {
  if (!isKey(d.date)) throw badRequest("Please choose a valid date.", { date: "Invalid date." });
  if (d.date > todayKey()) throw badRequest("You can only regularise past or current days.", { date: "Date cannot be in the future." });
  if (!hm.test(d.checkIn)) throw badRequest("Enter check-in as HH:MM.", { checkIn: "Use HH:MM." });
  if (!hm.test(d.checkOut)) throw badRequest("Enter check-out as HH:MM.", { checkOut: "Use HH:MM." });
  if (d.checkOut <= d.checkIn) throw badRequest("Check-out must be after check-in.", { checkOut: "Must be after check-in." });
  const dup = await db.regularizationRequest.findFirst({ where: { userId: user.uid, date: fromKey(d.date), status: "PENDING" } });
  if (dup) throw new HttpError(409, "You already have a pending regularisation for this date.", { date: "Already requested." });
  const r = await db.regularizationRequest.create({ data: { userId: user.uid, date: fromKey(d.date), checkIn: d.checkIn, checkOut: d.checkOut, reason: d.reason } });
  const me = await db.employeeProfile.findUnique({ where: { userId: user.uid }, include: { manager: { select: { userId: true } } } });
  if (me?.manager) await notify(me.manager.userId, `${user.name} requested attendance regularisation`, `${d.date}, ${d.checkIn} to ${d.checkOut}`, "/approvals", "approval");
  return { id: r.id };
}

export async function decideRegularization(user: SessionUser, id: string, decision: "APPROVED" | "REJECTED", comment: string) {
  const r = await db.regularizationRequest.findUnique({ where: { id } });
  if (!r) throw notFound("Request not found.");
  if (!(await canDecideFor(user, r.userId))) throw forbidden("Only the employee's manager or HR can decide this request.");
  if (r.status !== "PENDING") throw new HttpError(409, `This request was already ${r.status.toLowerCase()}.`);
  if (decision === "REJECTED" && !comment.trim()) throw badRequest("Please give a reason when rejecting.", { comment: "A reason is required." });
  const date = keyOf(r.date);
  await db.$transaction(async (tx) => {
    await tx.regularizationRequest.update({ where: { id }, data: { status: decision, decidedBy: user.uid, comment } });
    if (decision === "APPROVED") {
      const cin = new Date(`${date}T${r.checkIn}:00+05:30`), cout = new Date(`${date}T${r.checkOut}:00+05:30`);
      const where = { userId_date: { userId: r.userId, date: r.date } };
      const data = { checkIn: cin, checkOut: cout, kind: "PRESENT" as const, note: "Regularised" };
      await tx.attendance.upsert({ where, create: { userId: r.userId, date: r.date, ...data }, update: data });
    }
  });
  await notify(r.userId, `Regularisation ${decision.toLowerCase()}`, `${date}${comment ? `. ${user.name}: ${comment}` : ""}`, "/attendance", decision === "APPROVED" ? "success" : "warning");
  return { status: decision };
}

export async function regularizationInbox(ids: string[]) {
  const rows = await db.regularizationRequest.findMany({
    where: { status: "PENDING", userId: { in: ids } }, orderBy: { createdAt: "asc" },
    include: { user: { select: { name: true, profile: { select: { photoUrl: true, designation: { select: { title: true } } } } } } },
  });
  return rows.map((r) => ({ kind: "REGULARIZATION" as const, id: r.id, employee: r.user.name, photoUrl: r.user.profile?.photoUrl ?? "", designation: r.user.profile?.designation.title ?? "", date: keyOf(r.date), checkIn: r.checkIn, checkOut: r.checkOut, reason: r.reason, createdAt: r.createdAt.toISOString() }));
}

/* ---------- my team ---------- */
export async function team(user: SessionUser) {
  const ids = await reportIds(user.uid);
  const now = todayKey();
  const y = Number(now.slice(0, 4)), m = Number(now.slice(5, 7));
  const horizon = keyOf(new Date(fromKey(now).getTime() + 30 * 864e5));
  const [profiles, leaves, pendingLeave, pendingReg] = await Promise.all([
    db.employeeProfile.findMany({ where: { userId: { in: ids }, user: { status: { not: "INACTIVE" } } }, select: { id: true, userId: true, photoUrl: true, user: { select: { name: true } }, designation: { select: { title: true } }, department: { select: { name: true } } }, orderBy: { user: { name: "asc" } } }),
    db.leaveRequest.findMany({ where: { userId: { in: ids }, status: { in: ["PENDING", "APPROVED"] }, leaveType: { code: { not: "WFH" } }, startDate: { lte: fromKey(horizon) }, endDate: { gte: fromKey(now) } }, include: { leaveType: { select: { name: true, color: true } } }, orderBy: { startDate: "asc" } }),
    db.leaveRequest.count({ where: { userId: { in: ids }, status: "PENDING" } }),
    db.regularizationRequest.count({ where: { userId: { in: ids }, status: "PENDING" } }),
  ]);
  const members = await Promise.all(profiles.map(async (p) => {
    const [t, mo] = await Promise.all([today(p.userId), month(p.userId, y, m)]);
    let status: "IN_OFFICE" | "WFH" | "ON_LEAVE" | "HOLIDAY" | "WEEKEND" | "NOT_IN_YET" | "CHECKED_OUT" = "NOT_IN_YET";
    if (t.onLeave) status = "ON_LEAVE";
    else if (t.record?.checkIn) status = t.record.checkOut ? "CHECKED_OUT" : t.record.kind === "WFH" ? "WFH" : "IN_OFFICE";
    else if (t.holiday) status = "HOLIDAY";
    else if (t.weekend) status = "WEEKEND";
    return { id: p.id, userId: p.userId, name: p.user.name, designation: p.designation.title, department: p.department.name, photoUrl: p.photoUrl, status, checkIn: t.record?.checkIn ?? null, summary: mo.summary };
  }));
  const totals = members.reduce((a, x) => ({ present: a.present + x.summary.present, wfh: a.wfh + x.summary.wfh, leave: a.leave + x.summary.leave, absent: a.absent + x.summary.absent }), { present: 0, wfh: 0, leave: 0, absent: 0 });
  const nm = Object.fromEntries(profiles.map((p) => [p.userId, p.user.name]));
  return {
    date: now, month: { year: y, month: m },
    members, totals, pending: { leave: pendingLeave, regularization: pendingReg },
    leaves: leaves.map((l) => ({ id: l.id, userId: l.userId, name: nm[l.userId] ?? "", type: l.leaveType.name, color: l.leaveType.color, status: l.status, startDate: keyOf(l.startDate), endDate: keyOf(l.endDate), days: l.days })),
  };
}

/* ---------- whole company (HR and Super Admin) ---------- */
export type CompanyStatus = "IN_OFFICE" | "WFH" | "ON_LEAVE" | "HOLIDAY" | "WEEKEND" | "NOT_IN_YET" | "CHECKED_OUT";
/** Everyone's status today plus each person's summary for the chosen month. Heavier than team(), so it is HR-only and done in small batches. */
export async function everyone(year: number, m: number) {
  const now = todayKey();
  const profiles = await db.employeeProfile.findMany({
    where: { user: { status: { not: "INACTIVE" } } },
    select: { id: true, userId: true, user: { select: { name: true } }, designation: { select: { title: true } }, department: { select: { name: true } } },
    orderBy: { user: { name: "asc" } },
  });
  const members: { id: string; userId: string; name: string; designation: string; department: string; status: CompanyStatus; checkIn: string | null; checkOut: string | null; present: number; wfh: number; leave: number; halfDay: number; absent: number; avgHours: number }[] = [];
  for (let i = 0; i < profiles.length; i += 15) {
    const chunk = await Promise.all(profiles.slice(i, i + 15).map(async (p) => {
      const [t, mo] = await Promise.all([today(p.userId), month(p.userId, year, m)]);
      let status: CompanyStatus = "NOT_IN_YET";
      if (t.onLeave) status = "ON_LEAVE";
      else if (t.record?.checkIn) status = t.record.checkOut ? "CHECKED_OUT" : t.record.kind === "WFH" ? "WFH" : "IN_OFFICE";
      else if (t.holiday) status = "HOLIDAY";
      else if (t.weekend) status = "WEEKEND";
      const sm = mo.summary;
      return { id: p.id, userId: p.userId, name: p.user.name, designation: p.designation.title, department: p.department.name, status, checkIn: t.record?.checkIn ?? null, checkOut: t.record?.checkOut ?? null, present: sm.present, wfh: sm.wfh, leave: sm.leave, halfDay: sm.halfDay, absent: sm.absent, avgHours: sm.avgHours };
    }));
    members.push(...chunk);
  }
  const count = (st: CompanyStatus) => members.filter((x) => x.status === st).length;
  return { date: now, month: { year, month: m }, members, today: { inOffice: count("IN_OFFICE") + count("CHECKED_OUT"), wfh: count("WFH"), onLeave: count("ON_LEAVE"), notIn: count("NOT_IN_YET"), total: members.length } };
}

