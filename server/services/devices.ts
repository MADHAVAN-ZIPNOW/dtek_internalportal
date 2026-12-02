import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";

/**
 * Attendance machines (fingerprint, face, RFID card, QR). A machine reports punches; the daily check-in / check-out in Attendance is derived from them:
 * the first punch of the day is the check-in, the last one (at least 2 minutes later) is the check-out. The same punch sent twice changes nothing.
 * The machine's employee code must equal the employee's code in the portal (for example NX1001).
 */
export const hashKey = (k: string) => createHash("sha256").update(k).digest("hex");
export const newKey = () => "nxd_" + randomBytes(20).toString("hex");

const IST_MS = 330 * 60_000;
/** The calendar day (as local midnight, the same convention the Attendance module uses) that an instant falls on in India. */
export function istDay(at: Date) {
  const w = new Date(at.getTime() + IST_MS);
  return new Date(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate());
}

export async function deviceByKey(key: string | null) {
  if (!key) return null;
  const d = await db.attendanceDevice.findFirst({ where: { keyHash: hashKey(key), active: true } });
  return d;
}
export const deviceBySerial = (sn: string) => db.attendanceDevice.findFirst({ where: { serial: sn, active: true } });

export type PunchIn = { employeeCode: string; at: Date; direction?: string };

export async function ingestPunches(deviceId: string, rows: PunchIn[]) {
  const codes = [...new Set(rows.map((r) => r.employeeCode))];
  const profiles = await db.employeeProfile.findMany({ where: { employeeCode: { in: codes } }, select: { employeeCode: true, userId: true } });
  const byCode = new Map(profiles.map((p) => [p.employeeCode, p.userId]));
  const created = await db.punch.createMany({
    data: rows.map((r) => ({ deviceId, employeeCode: r.employeeCode, at: r.at, direction: r.direction ?? "auto", userId: byCode.get(r.employeeCode) ?? null })),
    skipDuplicates: true,
  });
  await db.attendanceDevice.update({ where: { id: deviceId }, data: { lastSeenAt: new Date() } });

  // recompute the days that were touched
  const touched = new Map<string, { userId: string; day: Date }>();
  for (const r of rows) {
    const userId = byCode.get(r.employeeCode);
    if (!userId) continue;
    const day = istDay(r.at);
    touched.set(`${userId}:${day.getTime()}`, { userId, day });
  }
  for (const { userId, day } of touched.values()) {
    const end = new Date(day.getTime() + 24 * 3_600_000);
    const punches = await db.punch.findMany({ where: { userId, at: { gte: new Date(day.getTime() - IST_MS * 0), lt: end } }, orderBy: { at: "asc" }, select: { at: true } });
    const same = punches.filter((p) => istDay(p.at).getTime() === day.getTime());
    if (!same.length) continue;
    const first = same[0]!.at, last = same[same.length - 1]!.at;
    const out = last.getTime() - first.getTime() >= 2 * 60_000 ? last : null;
    await db.attendance.upsert({
      where: { userId_date: { userId, date: day } },
      update: { checkIn: first, checkOut: out, kind: "PRESENT", note: "From the attendance machine" },
      create: { userId, date: day, checkIn: first, checkOut: out, kind: "PRESENT", note: "From the attendance machine" },
    });
  }
  const unknown = codes.filter((c) => !byCode.has(c));
  return { received: rows.length, accepted: created.count, duplicates: rows.length - created.count, unknownCodes: unknown };
}

/** ZKTeco / eSSL "ADMS push": one punch per line, tab separated: PIN, "YYYY-MM-DD HH:MM:SS" (device local time = India), status, verify mode, ... */
export function parseAttlog(body: string): PunchIn[] {
  const out: PunchIn[] = [];
  for (const line of body.split(/\r?\n/)) {
    const f = line.split("\t");
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec((f[1] ?? "").trim());
    if (!f[0]?.trim() || !m) continue;
    const at = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) - IST_MS);
    out.push({ employeeCode: f[0].trim(), at, direction: f[2]?.trim() === "1" ? "out" : f[2]?.trim() === "0" ? "in" : "auto" });
  }
  return out;
}
