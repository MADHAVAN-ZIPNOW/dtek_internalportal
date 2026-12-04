/** Finance audit trail: read-only view over the audit log rows written by finAudit (action "finance.*"), with before / after values. */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { badRequest, paging } from "@/lib/api";

const day = (v: string, end: boolean) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw badRequest("Dates must look like 2026-04-01.");
  const d = new Date(`${v}T00:00:00`);
  if (end) d.setHours(23, 59, 59, 999);
  return d;
};

export async function listFinanceAudit(q: URLSearchParams) {
  const { take, skip, page, size } = paging(q, 100);
  const and: Prisma.AuditLogWhereInput[] = [{ action: { startsWith: "finance." } }];
  const entity = q.get("entity"), entityId = q.get("entityId"), actor = q.get("actor"), action = q.get("action"), text = q.get("q")?.trim();
  if (entity) and.push({ entity });
  if (entityId) and.push({ entityId });
  if (actor) and.push({ actorId: actor });
  if (action) and.push({ action: action.startsWith("finance.") ? action : `finance.${action}` });
  if (text) and.push({ OR: [{ detail: { contains: text, mode: "insensitive" } }, { entityId: { contains: text, mode: "insensitive" } }] });
  const from = q.get("from"), to = q.get("to");
  if (from) and.push({ createdAt: { gte: day(from, false) } });
  if (to) and.push({ createdAt: { lte: day(to, true) } });
  const where: Prisma.AuditLogWhereInput = { AND: and };
  const base: Prisma.AuditLogWhereInput = { action: { startsWith: "finance." } };

  const [rows, total, entities, actions, actors] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take, skip, include: { actor: { select: { id: true, name: true } } } }),
    db.auditLog.count({ where }),
    db.auditLog.groupBy({ by: ["entity"], where: base, orderBy: { entity: "asc" } }),
    db.auditLog.groupBy({ by: ["action"], where: base, orderBy: { action: "asc" } }),
    db.auditLog.groupBy({ by: ["actorId"], where: base }),
  ]);
  const actorIds = actors.map((a) => a.actorId).filter((x): x is string => !!x);
  const people = actorIds.length ? await db.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [];

  return {
    page, size, total,
    items: rows.map((r) => {
      const meta = (r.meta ?? null) as { before?: unknown; after?: unknown; [k: string]: unknown } | null;
      return { id: r.id, at: r.createdAt.toISOString(), actor: r.actor ? { id: r.actor.id, name: r.actor.name } : null, action: r.action.replace(/^finance\./, ""), entity: r.entity, entityId: r.entityId, detail: r.detail, ip: r.ip, meta };
    }),
    facets: { entities: entities.map((e) => e.entity), actions: actions.map((a) => a.action.replace(/^finance\./, "")), actors: people },
  };
}
