import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit, badRequest, notFound } from "@/lib/api";
import { can, type RoleKey } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";

export const ROLE_KEYS = ["EMPLOYEE", "MANAGER", "HR_ADMIN", "IT_ADMIN", "FINANCE_ADMIN", "SUPER_ADMIN"] as const;

/** Who may see a document: no audience = everyone; otherwise listed roles. Super Admin and content managers see all. */
export function docVisible(user: SessionUser): Prisma.DocumentWhereInput {
  if (user.roles.includes("SUPER_ADMIN") || can(user.roles, "content.manage")) return {};
  return { OR: [{ audience: { isEmpty: true } }, { audience: { hasSome: user.roles as RoleKey[] } }] };
}

export const documentInput = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(160),
  description: z.string().trim().max(600).default(""),
  categoryId: z.string().min(1, "Choose a category"),
  tags: z.array(z.string().trim().min(1).max(30)).max(12).default([]),
  audience: z.array(z.enum(ROLE_KEYS)).default([]),
  mandatory: z.boolean().default(false),
  content: z.string().max(100_000).default(""),
  fileUrl: z.string().max(500).default(""),
  fileName: z.string().max(200).default(""),
  fileSize: z.number().int().min(0).default(0),
});
export const documentPatch = documentInput.partial();
export const versionInput = z.object({
  note: z.string().trim().min(3, "Describe what changed").max(300),
  content: z.string().max(100_000).optional(),
  fileUrl: z.string().max(500).optional(),
  fileName: z.string().max(200).optional(),
  fileSize: z.number().int().min(0).optional(),
});

const include = { category: true, uploadedBy: { select: { name: true } } } satisfies Prisma.DocumentInclude;

export async function listDocuments(user: SessionUser, q: URLSearchParams, take: number, skip: number) {
  const and: Prisma.DocumentWhereInput[] = [docVisible(user)];
  const cat = q.get("category");
  if (cat) and.push({ category: { slug: cat } });
  const tag = q.get("tag");
  if (tag) and.push({ tags: { has: tag } });
  const s = q.get("q")?.trim();
  if (s) and.push({ OR: [{ title: { contains: s, mode: "insensitive" } }, { description: { contains: s, mode: "insensitive" } }, { tags: { has: s.toLowerCase() } }] });
  if (q.get("mandatory") === "1") and.push({ mandatory: true });
  const where = { AND: and };
  const sort = q.get("sort");
  const orderBy: Prisma.DocumentOrderByWithRelationInput = sort === "title" ? { title: "asc" } : sort === "oldest" ? { updatedAt: "asc" } : { updatedAt: "desc" };
  const [rows, total, categories, tagRows] = await Promise.all([
    db.document.findMany({ where, orderBy, take, skip, include, omit: { content: true } }),
    db.document.count({ where }),
    db.documentCategory.findMany({ orderBy: { name: "asc" } }),
    db.document.findMany({ where: docVisible(user), select: { tags: true, categoryId: true } }),
  ]);
  const acks = await db.documentAcknowledgement.findMany({ where: { userId: user.uid, documentId: { in: rows.map((r) => r.id) } } });
  const counts: Record<string, number> = {};
  const tagSet = new Set<string>();
  for (const t of tagRows) { counts[t.categoryId] = (counts[t.categoryId] ?? 0) + 1; t.tags.forEach((x) => tagSet.add(x)); }
  return {
    items: rows.map((d) => ({ ...d, acknowledged: !d.mandatory || acks.some((a) => a.documentId === d.id && a.version === d.version) })),
    total,
    categories: categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug, count: counts[c.id] ?? 0 })),
    tags: [...tagSet].sort(),
  };
}

export async function pendingAcks(user: SessionUser) {
  const docs = await db.document.findMany({ where: { AND: [docVisible(user), { mandatory: true }] }, include, omit: { content: true }, orderBy: { updatedAt: "desc" } });
  const acks = await db.documentAcknowledgement.findMany({ where: { userId: user.uid, documentId: { in: docs.map((d) => d.id) } } });
  return docs.filter((d) => !acks.some((a) => a.documentId === d.id && a.version === d.version));
}

export async function getDocument(user: SessionUser, id: string) {
  const d = await db.document.findFirst({ where: { AND: [{ id }, docVisible(user)] }, include });
  if (!d) throw notFound("Document not found.");
  const [versions, ack] = await Promise.all([
    db.documentVersion.findMany({ where: { documentId: id }, orderBy: { version: "desc" } }),
    db.documentAcknowledgement.findFirst({ where: { documentId: id, userId: user.uid, version: d.version } }),
  ]);
  return { ...d, versions, acknowledgedAt: ack?.at ?? null, needsAck: d.mandatory && !ack };
}

export async function acknowledge(user: SessionUser, id: string) {
  const d = await db.document.findFirst({ where: { AND: [{ id }, docVisible(user)] } });
  if (!d) throw notFound("Document not found.");
  if (!d.mandatory) throw badRequest("This document does not need acknowledgement.");
  await db.documentAcknowledgement.upsert({
    where: { documentId_userId_version: { documentId: id, userId: user.uid, version: d.version } },
    create: { documentId: id, userId: user.uid, version: d.version }, update: {},
  });
  return { ok: true };
}

export async function createDocument(user: SessionUser, input: z.infer<typeof documentInput>) {
  const cat = await db.documentCategory.findUnique({ where: { id: input.categoryId } });
  if (!cat) throw badRequest("Unknown category.", { categoryId: "Choose a category" });
  const d = await db.document.create({
    data: { ...input, tags: input.tags.map((t) => t.toLowerCase()), uploadedById: user.uid, versions: { create: { version: 1, note: "Initial version" } } },
  });
  await audit(user, "document.create", "Document", d.id, d.title);
  return d;
}

export async function updateDocument(user: SessionUser, id: string, input: z.infer<typeof documentPatch>) {
  if (!(await db.document.findUnique({ where: { id } }))) throw notFound("Document not found.");
  const d = await db.document.update({ where: { id }, data: { ...input, ...(input.tags ? { tags: input.tags.map((t) => t.toLowerCase()) } : {}) } });
  await audit(user, "document.update", "Document", id, d.title);
  return d;
}

export async function publishVersion(user: SessionUser, id: string, input: z.infer<typeof versionInput>) {
  const cur = await db.document.findUnique({ where: { id } });
  if (!cur) throw notFound("Document not found.");
  const version = cur.version + 1;
  const [d] = await db.$transaction([
    db.document.update({ where: { id }, data: { version, ...(input.content !== undefined ? { content: input.content } : {}), ...(input.fileUrl ? { fileUrl: input.fileUrl, fileName: input.fileName ?? "", fileSize: input.fileSize ?? 0 } : {}) } }),
    db.documentVersion.create({ data: { documentId: id, version, note: input.note } }),
  ]);
  await audit(user, "document.version", "Document", id, `${d.title} v${version}: ${input.note}`);
  return d;
}

export async function deleteDocument(user: SessionUser, id: string) {
  const d = await db.document.findUnique({ where: { id } });
  if (!d) throw notFound("Document not found.");
  await db.document.delete({ where: { id } });
  await audit(user, "document.delete", "Document", id, d.title);
}

/** Acknowledgement tracking for the current version: everyone who can see the document, acknowledged or not. */
export async function ackTracking(id: string) {
  const d = await db.document.findUnique({ where: { id } });
  if (!d) throw notFound("Document not found.");
  const users = await db.user.findMany({
    where: { status: "ACTIVE", ...(d.audience.length ? { roles: { some: { role: { key: { in: [...d.audience, "SUPER_ADMIN"] } } } } } : {}) },
    select: { id: true, name: true, email: true, profile: { select: { employeeCode: true, department: { select: { name: true } } } } },
    orderBy: { name: "asc" },
  });
  const acks = await db.documentAcknowledgement.findMany({ where: { documentId: id, version: d.version } });
  const at = new Map(acks.map((a) => [a.userId, a.at]));
  const rows = users.map((u) => ({ id: u.id, name: u.name, email: u.email, code: u.profile?.employeeCode ?? "", department: u.profile?.department.name ?? "", acknowledgedAt: at.get(u.id) ?? null }));
  const done = rows.filter((r) => r.acknowledgedAt).length;
  return { document: { id: d.id, title: d.title, version: d.version, mandatory: d.mandatory }, rows, done, total: rows.length, percent: rows.length ? Math.round((done / rows.length) * 100) : 0 };
}

export function downloadText(d: { title: string; version: number; content: string; description: string }) {
  return `# ${d.title}\nVersion ${d.version}\n\n${d.description ? d.description + "\n\n" : ""}${d.content}\n`;
}
