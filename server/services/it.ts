import { z } from "zod";
import { db } from "@/lib/db";
import { audit, badRequest, notFound, notify } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { createItem, IT_CATEGORIES, staffFor } from "./hr-requests";

export { IT_CATEGORIES };
const DAY = 86_400_000;
const PRI = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

/* ---------------- Knowledge base ---------------- */
export const articleSchema = z.object({
  title: z.string().trim().min(5, "Title must be at least 5 characters.").max(160),
  category: z.enum(IT_CATEGORIES),
  body: z.string().trim().min(20, "Write at least 20 characters of content.").max(20000),
});

export async function searchArticles(q: string, category: string | null, take = 50) {
  const terms = q.split(/\s+/).map((t) => t.trim()).filter((t) => t.length > 1).slice(0, 6);
  const rows = await db.knowledgeArticle.findMany({
    where: {
      ...(category && (IT_CATEGORIES as readonly string[]).includes(category) ? { category: category as never } : {}),
      ...(terms.length ? { OR: terms.flatMap((t) => [{ title: { contains: t, mode: "insensitive" as const } }, { body: { contains: t, mode: "insensitive" as const } }]) } : {}),
    },
    orderBy: [{ helpful: "desc" }, { views: "desc" }],
    take,
  });
  return rows.map((a) => ({ id: a.id, title: a.title, category: a.category, views: a.views, helpful: a.helpful, updatedAt: a.updatedAt, snippet: a.body.replace(/\s+/g, " ").slice(0, 150) }));
}

export async function readArticle(id: string) {
  const a = await db.knowledgeArticle.findUnique({ where: { id } });
  if (!a) throw notFound("Article not found.");
  const upd = await db.knowledgeArticle.update({ where: { id }, data: { views: { increment: 1 } } });
  const related = await db.knowledgeArticle.findMany({ where: { category: a.category, id: { not: id } }, orderBy: { views: "desc" }, take: 3, select: { id: true, title: true } });
  return { id: a.id, title: a.title, body: a.body, category: a.category, views: upd.views, helpful: upd.helpful, updatedAt: a.updatedAt, related };
}

export async function markHelpful(id: string) {
  const a = await db.knowledgeArticle.findUnique({ where: { id }, select: { id: true } });
  if (!a) throw notFound("Article not found.");
  return db.knowledgeArticle.update({ where: { id }, data: { helpful: { increment: 1 } }, select: { helpful: true } });
}

/* ---------------- Service catalog (stored in SystemSetting "it.catalog") ---------------- */
export type CatalogItem = { id: string; name: string; description: string; icon: string; category: (typeof IT_CATEGORIES)[number]; priority: (typeof PRI)[number]; assetType?: string; template: string; enabled: boolean };
export const catalogSchema = z.object({
  items: z.array(z.object({
    id: z.string().min(1).max(60), name: z.string().trim().min(2, "Name is required").max(80), description: z.string().trim().max(240).default(""),
    icon: z.string().max(30).default("Laptop"), category: z.enum(IT_CATEGORIES), priority: z.enum(PRI),
    assetType: z.string().max(40).optional(), template: z.string().max(1000).default(""), enabled: z.boolean().default(true),
  })).max(60),
});
const DEFAULT_CATALOG: CatalogItem[] = [
  { id: "new-laptop", name: "New laptop", description: "Request a laptop for a new joiner or a replacement for an ageing device.", icon: "Laptop", category: "LAPTOP", priority: "MEDIUM", assetType: "Laptop", template: "Model preference:\nReason (new joiner / replacement):\nRequired by:", enabled: true },
  { id: "software-licence", name: "Software licence", description: "Get a licence for a standard or specialist tool.", icon: "AppWindow", category: "SOFTWARE", priority: "MEDIUM", template: "Software name and version:\nBusiness justification:\nManager approval (name):", enabled: true },
  { id: "vpn-access", name: "VPN access", description: "Secure remote access to the Nexora network.", icon: "ShieldCheck", category: "ACCESS", priority: "MEDIUM", template: "Device (company / personal):\nReason for access:\nDuration (permanent / until date):", enabled: true },
  { id: "shared-drive", name: "Shared-drive access", description: "Access to a team folder or shared drive.", icon: "FolderOpen", category: "ACCESS", priority: "LOW", template: "Drive or folder path:\nAccess level (read / edit):\nOwner or approver:", enabled: true },
  { id: "monitor", name: "External monitor", description: "A monitor, keyboard or other accessory for your desk.", icon: "Monitor", category: "HARDWARE", priority: "LOW", assetType: "Monitor", template: "Item needed (monitor, keyboard, mouse, dock):\nWork location:", enabled: true },
  { id: "wifi-network", name: "Network or Wi-Fi issue", description: "Slow, dropping or unavailable connection.", icon: "Wifi", category: "NETWORK", priority: "HIGH", template: "Location / floor:\nWhat happens and since when:\nWired or Wi-Fi:", enabled: true },
  { id: "mobile", name: "Company mobile", description: "Request a company-managed mobile device.", icon: "Smartphone", category: "HARDWARE", priority: "LOW", assetType: "Mobile", template: "Reason (role requirement):\nManager approval (name):", enabled: true },
  { id: "password-mfa", name: "Password or MFA reset", description: "Locked out or lost your authenticator device.", icon: "KeyRound", category: "ACCESS", priority: "URGENT", template: "Account (email / system):\nWhat happened:", enabled: true },
];
export async function getCatalog(all = false): Promise<CatalogItem[]> {
  const s = await db.systemSetting.findUnique({ where: { key: "it.catalog" } });
  let items = DEFAULT_CATALOG;
  if (s) { try { const p = JSON.parse(s.value); if (Array.isArray(p)) items = p; } catch { /* fall back to defaults */ } }
  return all ? items : items.filter((i) => i.enabled);
}
export async function saveCatalog(user: SessionUser, items: CatalogItem[]) {
  await db.systemSetting.upsert({ where: { key: "it.catalog" }, update: { value: JSON.stringify(items) }, create: { key: "it.catalog", value: JSON.stringify(items) } });
  await audit(user, "it.catalog.update", "SystemSetting", "it.catalog", `${items.length} catalog items`);
}

/* ---------------- Assets ----------------
 * AssetAssignment states: APPROVED + no returnedOn = in use; PENDING + requested = new-asset request; PENDING + !requested = return request;
 * REJECTED = declined request; returnedOn set = historical.
 */
export const assetSchema = z.object({
  tag: z.string().trim().min(3, "Asset tag is required").max(40),
  name: z.string().trim().min(2, "Name is required").max(100),
  type: z.string().trim().min(2, "Type is required").max(40),
  serial: z.string().trim().max(80).optional().default(""),
  status: z.enum(["IN_STOCK", "ASSIGNED", "REPAIR", "RETIRED"]).default("IN_STOCK"),
  purchasedOn: z.coerce.date({ message: "Enter a valid date" }),
  warrantyEnds: z.coerce.date({ message: "Enter a valid date" }),
});

export async function myAssets(user: SessionUser) {
  const rows = await db.assetAssignment.findMany({ where: { userId: user.uid }, include: { asset: true }, orderBy: { assignedOn: "desc" } });
  return rows.map((r) => {
    const pendingRequest = r.status === "PENDING" && r.requested && !r.returnedOn;
    const pendingReturn = r.status === "PENDING" && !r.requested && !r.returnedOn;
    const state = r.returnedOn ? "RETURNED" : pendingRequest ? "REQUESTED" : pendingReturn ? "RETURN_PENDING" : r.status === "REJECTED" ? "REJECTED" : "IN_USE";
    return { id: r.id, state, assignedOn: r.assignedOn, returnedOn: r.returnedOn, asset: { id: r.asset.id, tag: r.asset.tag, name: r.asset.name, type: r.asset.type, serial: r.asset.serial, warrantyEnds: r.asset.warrantyEnds } };
  });
}

export const requestAssetSchema = z.object({
  type: z.string().trim().min(2, "Choose what you need").max(40),
  reason: z.string().trim().min(10, "Tell us why you need it (at least 10 characters).").max(2000),
  priority: z.enum(PRI).default("MEDIUM"),
});
export async function requestAsset(user: SessionUser, input: z.infer<typeof requestAssetSchema>) {
  const isLaptop = /laptop/i.test(input.type);
  const ticket = await createItem("it", user, { category: isLaptop ? "LAPTOP" : "HARDWARE", subject: `Asset request: ${input.type}`, description: input.reason, priority: input.priority, attachmentUrl: "" });
  // reserve a matching in-stock asset for the approver when one exists (it stays IN_STOCK until approved)
  const reserved = await db.asset.findFirst({ where: { status: "IN_STOCK", type: { equals: input.type, mode: "insensitive" }, assignments: { none: { status: "PENDING", returnedOn: null } } }, orderBy: { purchasedOn: "desc" } });
  if (reserved) await db.assetAssignment.create({ data: { assetId: reserved.id, userId: user.uid, requested: true, status: "PENDING" } });
  return { ticket, reserved: !!reserved };
}

export async function requestReturn(user: SessionUser, assignmentId: string) {
  const a = await db.assetAssignment.findUnique({ where: { id: assignmentId }, include: { asset: true } });
  if (!a || a.userId !== user.uid) throw notFound("Asset not found.");
  if (a.returnedOn || a.status !== "APPROVED") throw badRequest("This asset is not currently assigned to you.");
  await db.assetAssignment.update({ where: { id: a.id }, data: { status: "PENDING", requested: false } });
  const staff = await staffFor("it");
  await Promise.all(staff.slice(0, 10).map((s) => notify(s.id, "Asset return requested", `${user.name} wants to return ${a.asset.name} (${a.asset.tag}).`, "/admin/it?tab=assets")));
  return { ok: true };
}

export async function listAssets() {
  const assets = await db.asset.findMany({
    orderBy: { tag: "asc" },
    include: { assignments: { where: { returnedOn: null, status: { in: ["APPROVED", "PENDING"] }, requested: false }, include: { user: { select: { id: true, name: true } } }, orderBy: { assignedOn: "desc" }, take: 1 } },
  });
  return assets.map((a) => {
    const cur = a.assignments[0];
    return { id: a.id, tag: a.tag, name: a.name, type: a.type, serial: a.serial, status: a.status, purchasedOn: a.purchasedOn, warrantyEnds: a.warrantyEnds, holder: cur ? { id: cur.user.id, name: cur.user.name } : null, returnPending: !!cur && cur.status === "PENDING" };
  });
}
export async function assetHistory(id: string) {
  const a = await db.asset.findUnique({ where: { id } });
  if (!a) throw notFound("Asset not found.");
  const rows = await db.assetAssignment.findMany({ where: { assetId: id }, include: { user: { select: { name: true } } }, orderBy: { assignedOn: "desc" } });
  return { asset: a, history: rows.map((r) => ({ id: r.id, user: r.user.name, assignedOn: r.assignedOn, returnedOn: r.returnedOn, status: r.status, requested: r.requested })) };
}
export async function createAsset(user: SessionUser, input: z.infer<typeof assetSchema>) {
  if (input.status === "ASSIGNED") input.status = "IN_STOCK";
  if (await db.asset.findUnique({ where: { tag: input.tag } })) throw badRequest("That asset tag already exists.", { tag: "Asset tag must be unique." });
  const a = await db.asset.create({ data: input });
  await audit(user, "asset.create", "Asset", a.id, `${a.tag} ${a.name}`);
  return a;
}
export async function updateAsset(user: SessionUser, id: string, input: Partial<z.infer<typeof assetSchema>>) {
  const cur = await db.asset.findUnique({ where: { id } });
  if (!cur) throw notFound("Asset not found.");
  if (input.tag && input.tag !== cur.tag && (await db.asset.findUnique({ where: { tag: input.tag } }))) throw badRequest("That asset tag already exists.", { tag: "Asset tag must be unique." });
  const open = await db.assetAssignment.count({ where: { assetId: id, returnedOn: null, status: { in: ["APPROVED", "PENDING"] }, requested: false } });
  if (input.status === "ASSIGNED" && !open) throw badRequest("Use Assign to give this asset to an employee.", { status: "Assign the asset to an employee instead." });
  if (input.status && input.status !== "ASSIGNED" && open) throw badRequest("Return the asset before changing its status.", { status: "Return the asset first." });
  const a = await db.asset.update({ where: { id }, data: input });
  await audit(user, "asset.update", "Asset", id, `${a.tag} updated`);
  return a;
}
export async function deleteAsset(user: SessionUser, id: string) {
  const cur = await db.asset.findUnique({ where: { id } });
  if (!cur) throw notFound("Asset not found.");
  if (cur.status === "ASSIGNED") throw badRequest("Return this asset before deleting it.");
  await db.asset.delete({ where: { id } });
  await audit(user, "asset.delete", "Asset", id, cur.tag);
}
export async function assignAsset(user: SessionUser, id: string, userId: string) {
  const a = await db.asset.findUnique({ where: { id } });
  if (!a) throw notFound("Asset not found.");
  if (a.status !== "IN_STOCK") throw badRequest("Only assets that are in stock can be assigned.");
  const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, status: true } });
  if (!target || target.status !== "ACTIVE") throw badRequest("Choose an active employee.", { userId: "Choose an employee." });
  await db.$transaction([
    db.assetAssignment.deleteMany({ where: { assetId: id, status: "PENDING", requested: true, returnedOn: null } }),
    db.assetAssignment.create({ data: { assetId: id, userId, status: "APPROVED", requested: false } }),
    db.asset.update({ where: { id }, data: { status: "ASSIGNED" } }),
  ]);
  await audit(user, "asset.assign", "Asset", id, `${a.tag} assigned to ${target.name}`);
  await notify(userId, "Asset assigned to you", `${a.name} (${a.tag}) is now assigned to you.`, "/it-helpdesk?tab=assets");
}
export async function returnAsset(user: SessionUser, id: string, toStatus: "IN_STOCK" | "REPAIR" = "IN_STOCK") {
  const cur = await db.assetAssignment.findFirst({ where: { assetId: id, returnedOn: null, requested: false, status: { in: ["APPROVED", "PENDING"] } }, include: { asset: true } });
  if (!cur) throw badRequest("This asset is not assigned to anyone.");
  await db.$transaction([
    db.assetAssignment.update({ where: { id: cur.id }, data: { returnedOn: new Date(), status: "APPROVED" } }),
    db.asset.update({ where: { id }, data: { status: toStatus } }),
  ]);
  await audit(user, "asset.return", "Asset", id, `${cur.asset.tag} returned`);
  await notify(cur.userId, "Asset return recorded", `${cur.asset.name} (${cur.asset.tag}) has been checked in.`, "/it-helpdesk?tab=assets");
}

export async function pendingAssetRequests() {
  const rows = await db.assetAssignment.findMany({ where: { status: "PENDING", returnedOn: null }, include: { asset: true, user: { select: { id: true, name: true } } }, orderBy: { assignedOn: "asc" } });
  return rows.map((r) => ({ id: r.id, kind: r.requested ? "REQUEST" : "RETURN", requestedOn: r.assignedOn, user: r.user, asset: { id: r.asset.id, tag: r.asset.tag, name: r.asset.name, type: r.asset.type } }));
}
export async function decideAssetRequest(user: SessionUser, id: string, approve: boolean) {
  const r = await db.assetAssignment.findUnique({ where: { id }, include: { asset: true } });
  if (!r || r.status !== "PENDING" || r.returnedOn) throw notFound("Request not found or already handled.");
  if (r.requested) {
    if (approve) {
      if (r.asset.status !== "IN_STOCK") throw badRequest("That asset is no longer in stock. Reject this and assign another one from the inventory.");
      await db.$transaction([db.assetAssignment.update({ where: { id }, data: { status: "APPROVED", requested: false, assignedOn: new Date() } }), db.asset.update({ where: { id: r.assetId }, data: { status: "ASSIGNED" } })]);
    } else await db.assetAssignment.update({ where: { id }, data: { status: "REJECTED" } });
  } else if (approve) {
    await db.$transaction([db.assetAssignment.update({ where: { id }, data: { status: "APPROVED", returnedOn: new Date() } }), db.asset.update({ where: { id: r.assetId }, data: { status: "IN_STOCK" } })]);
  } else await db.assetAssignment.update({ where: { id }, data: { status: "APPROVED" } });
  await audit(user, approve ? "asset.approve" : "asset.reject", "Asset", r.assetId, `${r.requested ? "Request" : "Return"} for ${r.asset.tag}`);
  await notify(r.userId, `Asset ${r.requested ? "request" : "return"} ${approve ? "approved" : "declined"}`, `${r.asset.name} (${r.asset.tag})`, "/it-helpdesk?tab=assets", approve ? "success" : "warning");
}

/* ---------------- Dashboard ---------------- */
export async function dashboard() {
  const now = new Date();
  const since = new Date(now.getTime() - 29 * DAY); since.setHours(0, 0, 0, 0);
  const [all, recent] = await Promise.all([
    db.iTTicket.findMany({ select: { status: true, category: true, createdAt: true, dueAt: true, updatedAt: true } }),
    db.iTTicket.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
  ]);
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const open = all.filter((t) => !["RESOLVED", "CLOSED"].includes(t.status));
  const count = (xs: string[]) => Object.entries(xs.reduce<Record<string, number>>((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {})).map(([name, value]) => ({ name, value }));
  const volume = Array.from({ length: 30 }, (_, i) => ({ date: ymd(new Date(since.getTime() + i * DAY)), tickets: 0 }));
  for (const t of recent) { const v = volume.find((x) => x.date === ymd(t.createdAt)); if (v) v.tickets++; }
  const avgAgeDays = open.length ? open.reduce((s, t) => s + (now.getTime() - t.createdAt.getTime()) / DAY, 0) / open.length : 0;
  const resolved = all.filter((t) => ["RESOLVED", "CLOSED"].includes(t.status));
  const overdue = open.filter((t) => t.dueAt < now).length;
  const breached = overdue + resolved.filter((t) => t.updatedAt > t.dueAt).length;
  const [assets, pending, warrantySoon] = await Promise.all([
    db.asset.groupBy({ by: ["status"], _count: true }),
    db.assetAssignment.count({ where: { status: "PENDING", returnedOn: null } }),
    db.asset.count({ where: { warrantyEnds: { gte: now, lte: new Date(now.getTime() + 60 * DAY) }, status: { not: "RETIRED" } } }),
  ]);
  return {
    totals: { total: all.length, open: open.length, overdue, avgAgeDays: Math.round(avgAgeDays * 10) / 10, breached, slaRate: all.length ? Math.round(100 - (breached / all.length) * 100) : 100 },
    byStatus: count(all.map((t) => t.status)), byCategory: count(all.map((t) => t.category)), volume,
    assets: { byStatus: assets.map((a) => ({ name: a.status, value: a._count })), pendingRequests: pending, warrantySoon },
  };
}
