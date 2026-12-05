/**
 * Read-only tools the assistant may call. Every tool runs as the SIGNED-IN person: it only calls the same permission-checked service code the
 * pages use, and a tool is only offered when the person's role allows it (checked again inside the handler). The model can never see more than this login can.
 */
import { tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { db } from "@/lib/db";
import { reportIds } from "@/lib/api";
import { can, permissionsOf, ROLE_LABEL, PERMISSIONS, type Permission } from "@/lib/rbac";
import { NAV } from "@/lib/nav";
import type { SessionUser } from "@/lib/session";
import { balances, myRequests, holidaysFor } from "../leave";
import { myAssets, dashboard as itDashboard } from "../it";
import { month as attendanceMonth, team as attendanceTeam } from "../attendance";
import { docVisible } from "../documents";

export const SERVER_NAME = "portal";
const MAX_CHARS = 7000;
const ok = (data: unknown) => {
  let text = JSON.stringify(data, null, 1);
  if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS) + "\n…(shortened)";
  return { content: [{ type: "text" as const, text }] };
};
const denied = () => ({ content: [{ type: "text" as const, text: "You do not have access to this." }], isError: true });
const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export function buildTools(user: SessionUser) {
  const defs: { need?: Permission; def: ReturnType<typeof tool> }[] = [];
  const add = <S extends z.ZodRawShape>(name: string, description: string, shape: S, need: Permission | undefined, run: (a: z.infer<z.ZodObject<S>>) => Promise<unknown>) =>
    defs.push({ need, def: tool(name, description, shape, async (a) => { if (need && !can(user.roles, need)) return denied(); try { return ok(await run(a as z.infer<z.ZodObject<S>>)); } catch (e) { console.error("[assistant tool]", name, e instanceof Error ? e.message : e); return { content: [{ type: "text" as const, text: "That information could not be read right now." }], isError: true }; } }, { annotations: { readOnlyHint: true } }) as never });

  add("who_am_i", "The signed-in person: name, roles, department, designation, location, manager.", {}, undefined, async () => {
    const u = await db.user.findUnique({ where: { id: user.uid }, select: { name: true, email: true, profile: { select: { employeeCode: true, joinedOn: true, department: { select: { name: true } }, designation: { select: { title: true } }, location: { select: { name: true } }, manager: { select: { user: { select: { name: true } } } } } } } });
    return { name: u?.name, email: u?.email, roles: user.roles.map((r) => ROLE_LABEL[r]), employeeCode: u?.profile?.employeeCode, joinedOn: ymd(u?.profile?.joinedOn), department: u?.profile?.department.name, designation: u?.profile?.designation.title, location: u?.profile?.location.name, manager: u?.profile?.manager?.user.name ?? null };
  });
  add("what_can_i_do", "What this person's role may do in the portal: permissions and the menu pages they can open.", {}, undefined, async () => ({
    roles: user.roles.map((r) => ROLE_LABEL[r]),
    permissions: [...permissionsOf(user.roles)].map((p) => PERMISSIONS[p]),
    pages: NAV.flatMap((s) => s.items.filter((i) => !i.need || can(user.roles, i.need)).map((i) => ({ section: s.title, page: i.label, path: i.href }))),
  }));
  add("my_leave_balances", "This person's leave balances for a year (total, used, pending, available per leave type).", { year: z.number().int().min(2020).max(2100).optional() }, undefined, async ({ year }) => balances(user.uid, year ?? new Date().getFullYear()));
  add("my_leave_requests", "This person's recent leave and work-from-home requests with status and approvers.", {}, undefined, async () => (await myRequests(user.uid)).slice(0, 15).map((r) => ({ type: r.type, startDate: r.startDate, endDate: r.endDate, days: r.days, halfDay: r.halfDay, reason: r.reason, status: r.status, approvals: r.approvals.map((a) => ({ approver: a.approver, decision: a.decision, comment: a.comment })) })));
  add("holidays", "Company holidays for a year that apply to this person's location (optional ones are marked).", { year: z.number().int().min(2020).max(2100).optional() }, undefined, async ({ year }) => (await holidaysFor(user.uid, year ?? new Date().getFullYear())).map((h) => ({ name: h.name, date: h.date, optional: h.optional })));
  add("my_attendance", "This person's attendance for a month: daily status and a summary.", { year: z.number().int().min(2020).max(2100), month: z.number().int().min(1).max(12) }, "attendance.self", async ({ year, month }) => attendanceMonth(user.uid, year, month));
  add("my_requests", "This person's own IT tickets and HR requests (latest 10 of each).", {}, "requests.raise", async () => {
    const [it, hr] = await Promise.all([
      db.iTTicket.findMany({ where: { requesterId: user.uid }, orderBy: { createdAt: "desc" }, take: 10, select: { code: true, category: true, subject: true, status: true, priority: true, createdAt: true } }),
      db.hRRequest.findMany({ where: { requesterId: user.uid }, orderBy: { createdAt: "desc" }, take: 10, select: { code: true, category: true, subject: true, status: true, priority: true, createdAt: true } }),
    ]);
    return { itTickets: it, hrRequests: hr };
  });
  add("my_assets", "Company equipment assigned to or requested by this person.", {}, "requests.raise", async () => (await myAssets(user)).map((a) => ({ state: a.state, assignedOn: ymd(a.assignedOn), tag: a.asset.tag, name: a.asset.name, type: a.asset.type })));
  add("documents_i_can_read", "Titles of documents and policies this person is allowed to read (latest 25).", {}, "docs.view", async () =>
    (await db.document.findMany({ where: docVisible(user), orderBy: { updatedAt: "desc" }, take: 25, select: { title: true, description: true, version: true, mandatory: true, category: { select: { name: true } } } })).map((d) => ({ title: d.title, category: d.category.name, version: d.version, mandatory: d.mandatory, about: d.description.slice(0, 160) })));
  add("announcements", "Current company announcements (latest 8).", {}, undefined, async () => {
    const now = new Date();
    return (await db.announcement.findMany({ where: { publishAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, orderBy: [{ pinned: "desc" }, { publishAt: "desc" }], take: 8, select: { title: true, publishAt: true } })).map((a) => ({ title: a.title, published: ymd(a.publishAt) }));
  });
  add("my_team", "The people who report to this person, with today's status (in office, WFH, on leave) and their month summary.", {}, "team.view", async () => {
    const t = await attendanceTeam(user);
    return (t as unknown as { members?: { name: string; designation: string; department: string; status: string }[] }).members?.map((m) => ({ name: m.name, designation: m.designation, department: m.department, today: m.status })) ?? t;
  });
  add("team_pending_leave", "Pending leave requests from this manager's own team.", {}, "approvals.decide", async () => {
    const ids = await reportIds(user.uid);
    return (await db.leaveRequest.findMany({ where: { userId: { in: ids }, status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 20, include: { user: { select: { name: true } }, leaveType: { select: { name: true } } } })).map((r) => ({ person: r.user.name, type: r.leaveType.name, from: ymd(r.startDate), to: ymd(r.endDate), days: r.days, reason: r.reason.slice(0, 200) }));
  });
  add("it_overview", "IT desk overview (open tickets and assets) for IT admins.", {}, "it.manage", async () => itDashboard());

  const allowed = defs.filter((d) => !d.need || can(user.roles, d.need));
  const server = createSdkMcpServer({ name: SERVER_NAME, version: "1.0.0", tools: allowed.map((d) => d.def) });
  const names = allowed.map((d) => `mcp__${SERVER_NAME}__${(d.def as unknown as { name: string }).name}`);
  return { server, names };
}
