/**
 * Work items (HR requests and IT tickets) share one lifecycle: raise, SLA due date, assignment, status, public comments and internal notes.
 * The generic engine lives here (kind "hr" or "it"); server/services/it.ts reuses it for the helpdesk.
 */
import { z } from "zod";
import { db } from "@/lib/db";
import { audit, badRequest, forbidden, notFound, notify } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { can } from "@/lib/rbac";

export type Kind = "hr" | "it";
export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const STATUSES = ["OPEN", "IN_PROGRESS", "ON_HOLD", "RESOLVED", "CLOSED"] as const;
export const HR_CATEGORIES = ["HR", "PAYROLL", "BENEFITS", "REIMBURSEMENT", "TRAVEL", "GENERAL"] as const;
export const IT_CATEGORIES = ["LAPTOP", "SOFTWARE", "NETWORK", "ACCESS", "HARDWARE", "OTHER"] as const;
export const SLA_DAYS: Record<(typeof PRIORITIES)[number], number> = { URGENT: 1, HIGH: 2, MEDIUM: 3, LOW: 5 };
const DAY = 86_400_000;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Delegate = Record<string, (args: any) => Promise<any>>;
const CFG = {
  hr: { model: () => db.hRRequest as unknown as Delegate, prefix: "HR", start: 1000, fk: "hrRequestId", entity: "HRRequest", userPath: "/hr-requests", adminPath: "/admin/hr", noun: "HR request", staffRole: "HR_ADMIN", manage: "hr.manage" as const },
  it: { model: () => db.iTTicket as unknown as Delegate, prefix: "IT", start: 2000, fk: "itTicketId", entity: "ITTicket", userPath: "/it-helpdesk", adminPath: "/admin/it", noun: "ticket", staffRole: "IT_ADMIN", manage: "it.manage" as const },
};
export const cfg = (k: Kind) => CFG[k];

export const attachmentSchema = z.string().max(500).refine((v) => v === "" || v.startsWith("/") || /^https?:\/\//.test(v), "Invalid attachment link").optional().default("");
export const raiseSchema = (cats: readonly [string, ...string[]]) => z.object({
  category: z.enum(cats),
  subject: z.string().trim().min(5, "Please enter at least 5 characters.").max(140, "Keep the subject under 140 characters."),
  description: z.string().trim().min(10, "Please describe the request in at least 10 characters.").max(5000),
  priority: z.enum(PRIORITIES).default("MEDIUM"),
  attachmentUrl: attachmentSchema,
});
export const commentSchema = z.object({ body: z.string().trim().min(1, "Write a comment first.").max(4000), internal: z.boolean().optional().default(false) });
export const updateSchema = z.object({
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  assigneeId: z.string().nullable().optional(),
});
export const bulkSchema = z.object({
  ids: z.array(z.string()).min(1).max(200),
  assigneeId: z.string().nullable().optional(),
  status: z.enum(STATUSES).optional(),
});

const label = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
const dueFor = (from: Date, p: (typeof PRIORITIES)[number]) => new Date(from.getTime() + SLA_DAYS[p] * DAY);
const isClosed = (s: string) => s === "RESOLVED" || s === "CLOSED";

type Row = { id: string; code: string; category: string; subject: string; description: string; priority: string; status: string; attachmentUrl: string; dueAt: Date; createdAt: Date; updatedAt: Date; requesterId: string; assigneeId: string | null; requester: { id: string; name: string; email: string }; assignee: { id: string; name: string } | null };
const include = { requester: { select: { id: true, name: true, email: true } }, assignee: { select: { id: true, name: true } } };
const shape = (r: Row) => ({
  id: r.id, code: r.code, category: r.category, subject: r.subject, description: r.description, priority: r.priority, status: r.status,
  attachmentUrl: r.attachmentUrl, dueAt: r.dueAt, createdAt: r.createdAt, updatedAt: r.updatedAt,
  overdue: !isClosed(r.status) && r.dueAt.getTime() < Date.now(),
  requester: r.requester, assignee: r.assignee,
});

async function nextCode(kind: Kind) {
  const c = CFG[kind];
  const all = (await c.model().findMany({ select: { code: true } })) as { code: string }[];
  const max = all.reduce((m, x) => Math.max(m, Number(x.code.split("-")[1]) || 0), 0);
  return `${c.prefix}-${Math.max(max + 1, c.start)}`;
}

export async function staffFor(kind: Kind) {
  return db.user.findMany({
    where: { status: "ACTIVE", roles: { some: { role: { key: { in: [CFG[kind].staffRole as never, "SUPER_ADMIN" as never] } } } } },
    select: { id: true, name: true }, orderBy: { name: "asc" },
  });
}

export async function createItem(kind: Kind, user: SessionUser, input: { category: string; subject: string; description: string; priority: (typeof PRIORITIES)[number]; attachmentUrl: string }) {
  const c = CFG[kind];
  const now = new Date();
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const row = (await c.model().create({ data: { code: await nextCode(kind), requesterId: user.uid, ...input, dueAt: dueFor(now, input.priority), createdAt: now }, include })) as Row;
      const staff = await staffFor(kind);
      await Promise.all(staff.filter((s) => s.id !== user.uid).slice(0, 10).map((s) => notify(s.id, `New ${c.noun} ${row.code}`, `${user.name}: ${input.subject}`, c.adminPath, "info")));
      return shape(row);
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") continue;
      throw e;
    }
  }
  throw badRequest("Could not generate a request number. Please try again.");
}

export async function listItems(kind: Kind, where: Record<string, unknown>) {
  const rows = (await CFG[kind].model().findMany({ where, include, orderBy: { createdAt: "desc" }, take: 2000 })) as Row[];
  return rows.map(shape);
}

async function load(kind: Kind, user: SessionUser, id: string) {
  const c = CFG[kind];
  const row = (await c.model().findUnique({ where: { id }, include })) as Row | null;
  const admin = can(user.roles, c.manage);
  if (!row || (!admin && row.requesterId !== user.uid)) throw notFound(`${label(c.noun)} not found.`); // never reveal that it exists
  return { row, admin, c };
}

export async function getItem(kind: Kind, user: SessionUser, id: string, adminView: boolean) {
  const { row, admin, c } = await load(kind, user, id);
  const asAdmin = admin && adminView; // internal notes are only ever shown to staff in the admin console
  const comments = await db.ticketComment.findMany({ where: { [c.fk]: id, ...(asAdmin ? {} : { internal: false }) }, include: { author: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } });
  const logs = await db.auditLog.findMany({ where: { entity: c.entity, entityId: id, action: { startsWith: "work." } }, include: { actor: { select: { name: true } } }, orderBy: { createdAt: "asc" } });
  const events = [
    { at: row.createdAt, text: `Raised by ${row.requester.name}`, kind: "created" },
    ...logs
      .filter((l) => asAdmin ? l.action !== "work.note" : ["work.status", "work.assign"].includes(l.action))
      .map((l) => ({ at: l.createdAt, text: asAdmin ? `${l.detail} (by ${l.actor?.name ?? "system"})` : l.detail, kind: l.action.replace("work.", "") })),
  ];
  return {
    ...shape(row),
    comments: comments.map((m) => ({ id: m.id, body: m.body, internal: m.internal, createdAt: m.createdAt, author: m.author, mine: m.authorId === user.uid, staff: m.authorId !== row.requesterId })),
    timeline: events,
  };
}

export async function addComment(kind: Kind, user: SessionUser, id: string, input: { body: string; internal: boolean }) {
  const { row, admin, c } = await load(kind, user, id);
  if (input.internal && !admin) throw forbidden("Only staff can add internal notes.");
  const isRequester = row.requesterId === user.uid;
  if (isRequester && row.status === "CLOSED") throw badRequest("This request is closed. Please raise a new one.");
  const m = await db.ticketComment.create({ data: { authorId: user.uid, body: input.body, internal: input.internal, [c.fk]: id } });
  // a reply from the requester on a resolved/on-hold item re-opens it for staff
  if (isRequester && !input.internal && (row.status === "RESOLVED" || row.status === "ON_HOLD")) await c.model().update({ where: { id }, data: { status: "OPEN" } });
  else await c.model().update({ where: { id }, data: { updatedAt: new Date() } });
  if (!input.internal) {
    if (!isRequester) await notify(row.requesterId, `New reply on ${row.code}`, input.body.slice(0, 140), `${c.userPath}?open=${id}`, "info");
    else if (row.assigneeId) await notify(row.assigneeId, `${row.requester.name} replied on ${row.code}`, input.body.slice(0, 140), `${c.adminPath}?open=${id}`, "info");
  } else await audit(user, "work.note", c.entity, id, "Internal note added");
  return { id: m.id };
}

async function applyUpdate(kind: Kind, user: SessionUser, row: Row, patch: z.infer<typeof updateSchema>) {
  const c = CFG[kind];
  const data: Record<string, unknown> = {};
  const notes: string[] = [];
  if (patch.status && patch.status !== row.status) {
    data.status = patch.status;
    await audit(user, "work.status", c.entity, row.id, `Status changed from ${label(row.status)} to ${label(patch.status)}`);
    notes.push(`status is now ${label(patch.status)}`);
  }
  if (patch.priority && patch.priority !== row.priority) {
    data.priority = patch.priority;
    data.dueAt = dueFor(row.createdAt, patch.priority);
    await audit(user, "work.priority", c.entity, row.id, `Priority changed from ${label(row.priority)} to ${label(patch.priority)}`);
  }
  if (patch.assigneeId !== undefined && patch.assigneeId !== row.assigneeId) {
    let name = "";
    if (patch.assigneeId) {
      const staff = (await staffFor(kind)).find((s) => s.id === patch.assigneeId);
      if (!staff) throw badRequest("That person cannot be assigned to this queue.", { assigneeId: "Choose a team member." });
      name = staff.name;
      if (staff.id !== user.uid) await notify(staff.id, `${row.code} assigned to you`, row.subject, `${c.adminPath}?open=${row.id}`, "info");
    }
    data.assigneeId = patch.assigneeId;
    if (patch.assigneeId && !patch.status && row.status === "OPEN") { data.status = "IN_PROGRESS"; }
    await audit(user, "work.assign", c.entity, row.id, patch.assigneeId ? `Assigned to ${name}` : "Unassigned");
    if (patch.assigneeId) notes.push(`it has been assigned to ${name}`);
  }
  if (!Object.keys(data).length) return false;
  await c.model().update({ where: { id: row.id }, data });
  if (notes.length) await notify(row.requesterId, `Update on ${row.code}`, `${row.subject}: ${notes.join(", ")}.`, `${c.userPath}?open=${row.id}`, "info");
  return true;
}

export async function updateItem(kind: Kind, user: SessionUser, id: string, patch: z.infer<typeof updateSchema>) {
  const { row } = await load(kind, user, id);
  await applyUpdate(kind, user, row, patch);
  return getItem(kind, user, id, true);
}

export async function bulkUpdate(kind: Kind, user: SessionUser, input: z.infer<typeof bulkSchema>) {
  const rows = (await CFG[kind].model().findMany({ where: { id: { in: input.ids } }, include })) as Row[];
  let n = 0;
  for (const r of rows) if (await applyUpdate(kind, user, r, { status: input.status, assigneeId: input.assigneeId })) n++;
  await audit(user, "work.bulk", CFG[kind].entity, "", `Bulk update on ${rows.length} items`);
  return { updated: n };
}

export async function statsFor(kind: Kind) {
  const m = CFG[kind].model();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const live = { in: ["OPEN", "IN_PROGRESS", "ON_HOLD"] };
  const [open, overdue, resolvedMonth, unassigned] = await Promise.all([
    m.count({ where: { status: live } }),
    m.count({ where: { status: live, dueAt: { lt: now } } }),
    m.count({ where: { status: { in: ["RESOLVED", "CLOSED"] }, updatedAt: { gte: monthStart } } }),
    m.count({ where: { status: live, assigneeId: null } }),
  ]);
  return { open, overdue, resolvedMonth, unassigned };
}
