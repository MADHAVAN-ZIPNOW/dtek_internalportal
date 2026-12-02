import { db } from "@/lib/db";
import { can, type RoleKey } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";

export type SearchItem = { id: string; title: string; subtitle?: string; href: string };
export type SearchGroup = { type: string; label: string; items: SearchItem[] };

const PER_GROUP = 5;
const clip = (s: string, n = 110) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export async function globalSearch(user: SessionUser, raw: string, perGroup = PER_GROUP): Promise<{ groups: SearchGroup[] }> {
  const q = raw.trim();
  if (q.length < 2) return { groups: [] };
  const has = { contains: q, mode: "insensitive" as const };
  const now = new Date();
  const seeAllDocs = can(user.roles, "content.manage");
  const audienceOk = (roles: RoleKey[]) => ({ OR: [{ audience: { isEmpty: true } }, { audience: { hasSome: roles } }] });

  const [people, docs, news, tickets, requests, faqs] = await Promise.all([
    can(user.roles, "directory.view")
      ? db.user.findMany({
          where: { status: { not: "INACTIVE" }, OR: [{ name: has }, { email: has }, { profile: { is: { designation: { is: { title: has } } } } }, { profile: { is: { department: { is: { name: has } } } } }] },
          include: { profile: { include: { designation: true, department: true } } }, orderBy: { name: "asc" }, take: perGroup,
        })
      : [],
    can(user.roles, "docs.view")
      ? db.document.findMany({
          where: { AND: [{ OR: [{ title: has }, { description: has }, { tags: { has: q.toLowerCase() } }, { tags: { has: q } }] }, ...(seeAllDocs ? [] : [audienceOk(user.roles)])] },
          include: { category: true }, orderBy: { updatedAt: "desc" }, take: perGroup,
        })
      : [],
    db.announcement.findMany({
      where: { AND: [{ OR: [{ title: has }, { body: has }] }, { publishAt: { lte: now } }, { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, ...(can(user.roles, "content.manage") ? [] : [audienceOk(user.roles)])] },
      orderBy: { publishAt: "desc" }, take: perGroup,
    }),
    can(user.roles, "requests.raise")
      ? db.iTTicket.findMany({
          where: { AND: [{ OR: [{ subject: has }, { code: has }, { description: has }] }, can(user.roles, "it.manage") ? {} : { requesterId: user.uid }] },
          orderBy: { createdAt: "desc" }, take: perGroup,
        })
      : [],
    can(user.roles, "requests.raise")
      ? db.hRRequest.findMany({
          where: { AND: [{ OR: [{ subject: has }, { code: has }, { description: has }] }, can(user.roles, "hr.manage") ? {} : { requesterId: user.uid }] },
          orderBy: { createdAt: "desc" }, take: perGroup,
        })
      : [],
    db.faq.findMany({ where: { OR: [{ question: has }, { answer: has }] }, take: perGroup }),
  ]);

  const groups: SearchGroup[] = [
    { type: "people", label: "People", items: people.map((u) => ({ id: u.id, title: u.name, subtitle: [u.profile?.designation.title, u.profile?.department.name].filter(Boolean).join(" · ") || u.email, href: `/directory/${u.id}` })) },
    { type: "documents", label: "Documents & policies", items: docs.map((d) => ({ id: d.id, title: d.title, subtitle: clip(d.description || d.category.name), href: `/documents/${d.id}` })) },
    { type: "announcements", label: "Announcements", items: news.map((a) => ({ id: a.id, title: a.title, subtitle: clip(a.body.replace(/\s+/g, " ")), href: "/announcements" })) },
    { type: "tickets", label: "IT tickets", items: tickets.map((t) => ({ id: t.id, title: `${t.code} · ${t.subject}`, subtitle: `${t.status.replace(/_/g, " ").toLowerCase()} · ${t.priority.toLowerCase()} priority`, href: `/it-helpdesk?ticket=${t.id}` })) },
    { type: "requests", label: "HR requests", items: requests.map((r) => ({ id: r.id, title: `${r.code} · ${r.subject}`, subtitle: `${r.status.replace(/_/g, " ").toLowerCase()} · ${r.category.toLowerCase()}`, href: `/hr-requests?request=${r.id}` })) },
    { type: "faqs", label: "FAQs", items: faqs.map((f) => ({ id: f.id, title: f.question, subtitle: clip(f.answer), href: `/it-helpdesk?tab=kb&q=${encodeURIComponent(f.question)}` })) },
  ];
  return { groups: groups.filter((g) => g.items.length) };
}
