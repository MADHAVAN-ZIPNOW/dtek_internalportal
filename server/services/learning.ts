import { z } from "zod";
import { db } from "@/lib/db";
import { audit, badRequest, notFound, notify } from "@/lib/api";
import type { SessionUser } from "@/lib/session";

export const progressInput = z.object({ percent: z.coerce.number().int().min(0, "Progress is 0 to 100").max(100, "Progress is 0 to 100") });
export const skillInput = z.object({
  skill: z.string().trim().min(2, "Skill name is too short").max(40, "Skill name is too long"),
  level: z.coerce.number().int().min(1, "Level is 1 to 5").max(5, "Level is 1 to 5"),
});

export async function catalogue(user: SessionUser) {
  const [resources, mine] = await Promise.all([
    db.learningResource.findMany({ orderBy: [{ kind: "asc" }, { title: "asc" }] }),
    db.learningProgress.findMany({ where: { userId: user.uid } }),
  ]);
  const pct = new Map(mine.map((m) => [m.resourceId, m.percent]));
  const items = resources.map((r) => ({ ...r, percent: pct.get(r.id) ?? 0, started: pct.has(r.id) }));
  return {
    items,
    kinds: [...new Set(resources.map((r) => r.kind))].sort(),
    levels: [...new Set(resources.map((r) => r.level))],
    summary: { started: items.filter((i) => i.started && i.percent < 100).length, completed: items.filter((i) => i.percent === 100).length, hours: Math.round(items.reduce((s, i) => s + (i.durationHrs * i.percent) / 100, 0) * 10) / 10 },
  };
}
export async function setProgress(user: SessionUser, resourceId: string, percent: number) {
  if (!(await db.learningResource.findUnique({ where: { id: resourceId } }))) throw notFound("Course not found.");
  return db.learningProgress.upsert({ where: { userId_resourceId: { userId: user.uid, resourceId } }, create: { userId: user.uid, resourceId, percent }, update: { percent } });
}

export const mySkills = (user: SessionUser) => db.userSkill.findMany({ where: { userId: user.uid }, orderBy: [{ level: "desc" }, { skill: "asc" }] });
export async function saveSkill(user: SessionUser, i: z.infer<typeof skillInput>) {
  const existing = await db.userSkill.findFirst({ where: { userId: user.uid, skill: { equals: i.skill, mode: "insensitive" } } });
  if (existing) return db.userSkill.update({ where: { id: existing.id }, data: { level: i.level } });
  return db.userSkill.create({ data: { userId: user.uid, skill: i.skill, level: i.level } });
}
export async function removeSkill(user: SessionUser, id: string) {
  const r = await db.userSkill.deleteMany({ where: { id, userId: user.uid } });
  if (!r.count) throw notFound("Skill not found.");
}

/** Interest is remembered through the audit log (action career.interest) because the schema has no table for it. */
export async function openings(user: SessionUser) {
  const [jobs, mine] = await Promise.all([
    db.jobOpening.findMany({ where: { open: true }, orderBy: { postedOn: "desc" } }),
    db.auditLog.findMany({ where: { actorId: user.uid, action: "career.interest" }, select: { entityId: true } }),
  ]);
  const sent = new Set(mine.map((m) => m.entityId));
  return jobs.map((j) => ({ ...j, interestSent: sent.has(j.id) }));
}
export async function expressInterest(user: SessionUser, id: string) {
  const job = await db.jobOpening.findFirst({ where: { id, open: true } });
  if (!job) throw notFound("This opening is no longer available.");
  const done = await db.auditLog.findFirst({ where: { actorId: user.uid, action: "career.interest", entityId: id } });
  if (done) throw badRequest("You have already expressed interest in this role.");
  const hr = await db.user.findMany({ where: { status: "ACTIVE", roles: { some: { role: { key: "HR_ADMIN" } } } }, select: { id: true } });
  await Promise.all(hr.map((h) => notify(h.id, `Internal interest: ${job.title}`, `${user.name} expressed interest in ${job.title} (${job.department}, ${job.location}).`, "/admin/hr", "career")));
  await audit(user, "career.interest", "JobOpening", id, job.title);
  return { ok: true };
}

/** Review cycle cards. Dates are derived from the current calendar year; the data itself lives in the performance system. */
export function performanceCycles(now = new Date()) {
  const y = now.getFullYear();
  const mk = (id: string, name: string, owner: string, start: Date, due: Date, text: string) => {
    const state = now > due ? "Closed" : now >= start ? "Open" : "Upcoming";
    return { id, name, owner, text, opens: start, due, state };
  };
  const h2 = now.getMonth() >= 6;
  const cycle = h2 ? `H2 ${y}` : `H1 ${y}`;
  const s = h2 ? new Date(y, 11, 1) : new Date(y, 5, 1);
  return {
    cycle,
    items: [
      mk("self", "Self review", "You", s, new Date(s.getFullYear(), s.getMonth(), 14), "Reflect on goals, impact and growth areas for the cycle."),
      mk("manager", "Manager review", "Your manager", new Date(s.getFullYear(), s.getMonth(), 15), new Date(s.getFullYear(), s.getMonth(), 24), "Your manager writes feedback and proposes a rating."),
      mk("calibration", "Calibration", "HR and leadership", new Date(s.getFullYear(), s.getMonth(), 25), new Date(s.getFullYear(), s.getMonth() + 1, 5), "Ratings are aligned across teams before results are shared."),
    ],
  };
}
