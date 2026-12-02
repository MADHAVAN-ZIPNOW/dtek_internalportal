import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit, badRequest, notFound } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { ROLE_KEYS } from "./documents";

/* ---------------- Announcements ---------------- */
export const attachmentsInput = z.array(z.object({ name: z.string().max(200), url: z.string().max(500) })).max(8).default([]);
export const announcementInput = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(160),
  body: z.string().trim().min(5, "Write the announcement").max(20_000),
  imageUrl: z.string().trim().max(500).default(""),
  attachments: attachmentsInput,
  pinned: z.boolean().default(false),
  featured: z.boolean().default(false),
  audience: z.array(z.enum(ROLE_KEYS)).default([]),
  departmentIds: z.array(z.string()).default([]),
  publishAt: z.coerce.date().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
}).refine((v) => !v.expiresAt || !v.publishAt || v.expiresAt > v.publishAt, { path: ["expiresAt"], message: "Expiry must be after the publish date" });
export const announcementPatch = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  body: z.string().trim().min(5).max(20_000).optional(),
  imageUrl: z.string().trim().max(500).optional(),
  attachments: attachmentsInput.optional(),
  pinned: z.boolean().optional(),
  featured: z.boolean().optional(),
  audience: z.array(z.enum(ROLE_KEYS)).optional(),
  departmentIds: z.array(z.string()).optional(),
  publishAt: z.coerce.date().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
});

const ATTACH = /\n\n?\[attachments\]\n([\s\S]*)$/;
/** Attachments are stored at the end of the body as `[attachments]` then `name|url` lines (the schema has no column for them). */
export function splitBody(body: string) {
  const m = body.match(ATTACH);
  const text = m ? body.slice(0, m.index) : body;
  const attachments = (m?.[1] ?? "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [name, ...u] = l.split("|"); return { name: name!, url: u.join("|") }; }).filter((a) => a.url);
  return { text, attachments };
}
export function joinBody(text: string, attachments: { name: string; url: string }[]) {
  return attachments.length ? `${text}\n\n[attachments]\n${attachments.map((a) => `${a.name.replace(/\|/g, " ")}|${a.url}`).join("\n")}` : text;
}
type AnnRow = Prisma.AnnouncementGetPayload<{ include: { author: { select: { name: true } } } }>;
const annShape = (a: AnnRow) => { const { text, attachments } = splitBody(a.body); return { ...a, body: text, attachments, author: a.author.name }; };

export async function liveAnnouncements(user: SessionUser, opts: { featured?: boolean; q?: string; take?: number; skip?: number }) {
  const prof = await db.employeeProfile.findUnique({ where: { userId: user.uid }, select: { departmentId: true } });
  const now = new Date();
  const and: Prisma.AnnouncementWhereInput[] = [{ publishAt: { lte: now } }, { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }];
  if (opts.featured) and.push({ featured: true });
  if (opts.q) and.push({ OR: [{ title: { contains: opts.q, mode: "insensitive" } }, { body: { contains: opts.q, mode: "insensitive" } }] });
  const all = await db.announcement.findMany({ where: { AND: and }, orderBy: [{ pinned: "desc" }, { publishAt: "desc" }], include: { author: { select: { name: true } } } });
  // Audience and department targeting is applied here (rather than in SQL) so rows with an empty or missing list count as "everyone".
  const isSuper = user.roles.includes("SUPER_ADMIN");
  const visible = all.filter((a) => {
    const aud = a.audience ?? [];
    const deps = a.departmentIds ?? [];
    if (isSuper) return true;
    return (!aud.length || aud.some((r) => user.roles.includes(r))) && (!deps.length || (!!prof && deps.includes(prof.departmentId)));
  });
  const page = visible.slice(opts.skip ?? 0, opts.take ? (opts.skip ?? 0) + opts.take : undefined);
  return { total: visible.length, rows: page.map(annShape) };
}

export async function adminAnnouncements() {
  const rows = await db.announcement.findMany({ orderBy: { publishAt: "desc" }, include: { author: { select: { name: true } } } });
  return rows.map(annShape);
}

export async function createAnnouncement(user: SessionUser, i: z.infer<typeof announcementInput>) {
  const a = await db.announcement.create({
    data: { title: i.title, body: joinBody(i.body, i.attachments), imageUrl: i.imageUrl, pinned: i.pinned, featured: i.featured, audience: i.audience, departmentIds: i.departmentIds, ...(i.publishAt ? { publishAt: i.publishAt } : {}), expiresAt: i.expiresAt ?? null, authorId: user.uid },
  });
  await audit(user, "announcement.create", "Announcement", a.id, a.title);
  return a;
}
export async function updateAnnouncement(user: SessionUser, id: string, i: z.infer<typeof announcementPatch>) {
  const cur = await db.announcement.findUnique({ where: { id } });
  if (!cur) throw notFound("Announcement not found.");
  const old = splitBody(cur.body);
  const { body, attachments, ...rest } = i;
  const a = await db.announcement.update({ where: { id }, data: { ...rest, ...(body !== undefined || attachments !== undefined ? { body: joinBody(body ?? old.text, attachments ?? old.attachments) } : {}) } });
  await audit(user, "announcement.update", "Announcement", id, a.title);
  return a;
}
export async function deleteAnnouncement(user: SessionUser, id: string) {
  const a = await db.announcement.findUnique({ where: { id } });
  if (!a) throw notFound("Announcement not found.");
  await db.announcement.delete({ where: { id } });
  await audit(user, "announcement.delete", "Announcement", id, a.title);
}

/* ---------------- Events ---------------- */
export const eventInput = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(160),
  description: z.string().trim().max(5000).default(""),
  startsAt: z.coerce.date({ error: "Choose a start time" }),
  endsAt: z.coerce.date({ error: "Choose an end time" }),
  location: z.string().trim().max(200).default(""),
  optional: z.boolean().default(true),
  capacity: z.coerce.number().int().min(0, "Capacity cannot be negative").max(100000).default(0),
}).refine((v) => v.endsAt > v.startsAt, { path: ["endsAt"], message: "End must be after the start" });

type EventRow = Prisma.EventGetPayload<{ include: { registrations: { select: { userId: true } }; createdBy: { select: { name: true } } } }>;
const shape = (e: EventRow, uid: string) => ({
  id: e.id, title: e.title, description: e.description, startsAt: e.startsAt, endsAt: e.endsAt, location: e.location, optional: e.optional, capacity: e.capacity,
  createdBy: e.createdBy?.name ?? null,
  registrations: e.registrations.length, registered: e.registrations.some((r) => r.userId === uid), full: e.capacity > 0 && e.registrations.length >= e.capacity,
});
const regs = { registrations: { select: { userId: true } }, createdBy: { select: { name: true } } } as const;

export async function listEvents(user: SessionUser, q: URLSearchParams) {
  const where: Prisma.EventWhereInput = {};
  const month = q.get("month");
  if (q.get("upcoming") === "1") where.endsAt = { gte: new Date() };
  else if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split("-").map(Number) as [number, number];
    where.startsAt = { gte: new Date(y, m - 1, 1), lt: new Date(y, m, 1) };
  }
  const take = Math.min(100, Number(q.get("limit")) || 100);
  const rows = await db.event.findMany({ where, orderBy: { startsAt: "asc" }, take, include: regs });
  return { items: rows.map((e) => shape(e, user.uid)) };
}
export async function getEvent(user: SessionUser, id: string) {
  const e = await db.event.findUnique({ where: { id }, include: regs });
  if (!e) throw notFound("Event not found.");
  return shape(e, user.uid);
}
export async function register(user: SessionUser, id: string) {
  const e = await db.event.findUnique({ where: { id }, include: regs });
  if (!e) throw notFound("Event not found.");
  if (!e.optional) throw badRequest("This event is mandatory, so there is nothing to register for.");
  if (e.endsAt < new Date()) throw badRequest("This event has already finished.");
  if (e.registrations.some((r) => r.userId === user.uid)) return getEvent(user, id);
  if (e.capacity > 0 && e.registrations.length >= e.capacity) throw badRequest("Sorry, this event is full.");
  await db.eventRegistration.create({ data: { eventId: id, userId: user.uid } }).catch(() => undefined);
  return getEvent(user, id);
}
export async function unregister(user: SessionUser, id: string) {
  await db.eventRegistration.deleteMany({ where: { eventId: id, userId: user.uid } });
  return getEvent(user, id);
}
export async function createEvent(user: SessionUser, i: z.infer<typeof eventInput>) {
  const e = await db.event.create({ data: { ...i, createdById: user.uid } });
  await audit(user, "event.create", "Event", e.id, e.title);
  return e;
}
export async function updateEvent(user: SessionUser, id: string, i: z.infer<typeof eventInput>) {
  if (!(await db.event.findUnique({ where: { id } }))) throw notFound("Event not found.");
  const e = await db.event.update({ where: { id }, data: i });
  await audit(user, "event.update", "Event", id, e.title);
  return e;
}
export async function deleteEvent(user: SessionUser, id: string) {
  const e = await db.event.findUnique({ where: { id } });
  if (!e) throw notFound("Event not found.");
  await db.event.delete({ where: { id } });
  await audit(user, "event.delete", "Event", id, e.title);
}
export async function attendees(id: string) {
  const rows = await db.eventRegistration.findMany({ where: { eventId: id }, orderBy: { at: "asc" }, include: { user: { select: { name: true, email: true, profile: { select: { employeeCode: true, department: { select: { name: true } } } } } } } });
  return rows.map((r) => ({ id: r.id, name: r.user.name, email: r.user.email, code: r.user.profile?.employeeCode ?? "", department: r.user.profile?.department.name ?? "", registeredAt: r.at }));
}
export async function adminEvents() {
  const rows = await db.event.findMany({ orderBy: { startsAt: "desc" }, include: regs });
  return rows.map((e) => shape(e, ""));
}
