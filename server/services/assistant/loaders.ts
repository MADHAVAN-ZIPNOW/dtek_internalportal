/** The read-only lookups behind the assistant. Used two ways: as tools (local Claude) and as a data bundle fetched BEFORE each question (Team-Pulse route).
 *  Every loader runs as the signed-in person and goes through the same permission-checked services as the pages. */
import { db } from "@/lib/db";
import { reportIds } from "@/lib/api";
import { can, permissionsOf, ROLE_LABEL, PERMISSIONS, type Permission } from "@/lib/rbac";
import { NAV } from "@/lib/nav";
import type { SessionUser } from "@/lib/session";
import { balances, myRequests, holidaysFor } from "../leave";
import { myAssets, dashboard as itDashboard } from "../it";
import { month as attendanceMonth, team as attendanceTeam } from "../attendance";
import { docVisible } from "../documents";

const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const nowYear = () => new Date().getFullYear();

export type Loader = { need?: Permission; run: (u: SessionUser, a?: { year?: number; month?: number }) => Promise<unknown> };

export const LOADERS: Record<string, Loader> = {
  who_am_i: { run: async (user) => {
    const u = await db.user.findUnique({ where: { id: user.uid }, select: { name: true, email: true, profile: { select: { employeeCode: true, joinedOn: true, department: { select: { name: true } }, designation: { select: { title: true } }, location: { select: { name: true } }, manager: { select: { user: { select: { name: true } } } } } } } });
    return { name: u?.name, email: u?.email, roles: user.roles.map((r) => ROLE_LABEL[r]), employeeCode: u?.profile?.employeeCode, joinedOn: ymd(u?.profile?.joinedOn), department: u?.profile?.department.name, designation: u?.profile?.designation.title, location: u?.profile?.location.name, manager: u?.profile?.manager?.user.name ?? null };
  } },
  what_can_i_do: { run: async (user) => ({
    roles: user.roles.map((r) => ROLE_LABEL[r]),
    permissions: [...permissionsOf(user.roles)].map((p) => PERMISSIONS[p]),
    pages: NAV.flatMap((s) => s.items.filter((i) => !i.need || can(user.roles, i.need)).map((i) => ({ section: s.title, page: i.label, path: i.href }))),
  }) },
  my_leave_balances: { run: async (user, a) => balances(user.uid, a?.year ?? nowYear()) },
  my_leave_requests: { run: async (user) => (await myRequests(user.uid)).slice(0, 15).map((r) => ({ type: r.type, startDate: r.startDate, endDate: r.endDate, days: r.days, halfDay: r.halfDay, reason: r.reason, status: r.status, approvals: r.approvals.map((x) => ({ approver: x.approver, decision: x.decision, comment: x.comment })) })) },
  holidays: { run: async (user, a) => {
    // "Upcoming" must work across New Year: with no year given, return this year and next, and mark which are already past.
    const years = a?.year ? [a.year] : [nowYear(), nowYear() + 1];
    const todayKey = new Date().toISOString().slice(0, 10);
    const rows = (await Promise.all(years.map((y) => holidaysFor(user.uid, y)))).flat().map((h) => ({ name: h.name, date: h.date, optional: h.optional, past: h.date < todayKey }));
    return rows.length ? rows : { holidays: [], note: `No holidays have been added to the portal for ${years.join(" or ")} yet.` };
  } },
  my_attendance: { need: "attendance.self", run: async (user, a) => { const n = new Date(); return attendanceMonth(user.uid, a?.year ?? n.getFullYear(), a?.month ?? n.getMonth() + 1); } },
  my_requests: { need: "requests.raise", run: async (user) => {
    const [it, hr] = await Promise.all([
      db.iTTicket.findMany({ where: { requesterId: user.uid }, orderBy: { createdAt: "desc" }, take: 10, select: { code: true, category: true, subject: true, status: true, priority: true, createdAt: true } }),
      db.hRRequest.findMany({ where: { requesterId: user.uid }, orderBy: { createdAt: "desc" }, take: 10, select: { code: true, category: true, subject: true, status: true, priority: true, createdAt: true } }),
    ]);
    return { itTickets: it, hrRequests: hr };
  } },
  my_assets: { need: "requests.raise", run: async (user) => (await myAssets(user)).map((a) => ({ state: a.state, assignedOn: ymd(a.assignedOn), tag: a.asset.tag, name: a.asset.name, type: a.asset.type })) },
  documents_i_can_read: { need: "docs.view", run: async (user) =>
    (await db.document.findMany({ where: docVisible(user), orderBy: { updatedAt: "desc" }, take: 25, select: { title: true, description: true, version: true, mandatory: true, category: { select: { name: true } } } })).map((d) => ({ title: d.title, category: d.category.name, version: d.version, mandatory: d.mandatory, about: d.description.slice(0, 160) })) },
  announcements: { run: async () => {
    const now = new Date();
    return (await db.announcement.findMany({ where: { publishAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, orderBy: [{ pinned: "desc" }, { publishAt: "desc" }], take: 8, select: { title: true, publishAt: true } })).map((x) => ({ title: x.title, published: ymd(x.publishAt) }));
  } },
  my_team: { need: "team.view", run: async (user) => {
    const t = await attendanceTeam(user);
    return (t as unknown as { members?: { name: string; designation: string; department: string; status: string }[] }).members?.map((m) => ({ name: m.name, designation: m.designation, department: m.department, today: m.status })) ?? t;
  } },
  team_pending_leave: { need: "approvals.decide", run: async (user) => {
    const ids = await reportIds(user.uid);
    return (await db.leaveRequest.findMany({ where: { userId: { in: ids }, status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 20, include: { user: { select: { name: true } }, leaveType: { select: { name: true } } } })).map((r) => ({ person: r.user.name, type: r.leaveType.name, from: ymd(r.startDate), to: ymd(r.endDate), days: r.days, reason: r.reason.slice(0, 200) }));
  } },
  it_overview: { need: "it.manage", run: async () => itDashboard() },
};

/** Which lookups a question needs (from its words, and the person's previous question for short follow-ups). Cheap and predictable: no model call. */
const ROUTES: { keys: string[]; re: RegExp }[] = [
  { keys: ["my_leave_balances", "my_leave_requests"], re: /leave|vacation|time off|days? off|balance|sick|casual|wfh|work from home|permission/i },
  { keys: ["holidays"], re: /holiday|festival|pongal|diwali|deepavali|long weekend|off day/i },
  { keys: ["my_attendance"], re: /attend|check.?in|check.?out|late|present|absent|punch|working hours|regulari[sz]/i },
  { keys: ["my_requests", "my_assets"], re: /ticket|helpdesk|it\b|hr request|request|laptop|asset|equipment|device|vpn|mouse|keyboard|issue/i },
  { keys: ["documents_i_can_read"], re: /polic|document|handbook|guideline|rule|code of conduct|acknowledg/i },
  { keys: ["announcements"], re: /announce|news|notice|what's new|update/i },
  { keys: ["my_team", "team_pending_leave"], re: /team|report(ee|s)|approve|approval|pending|who is (in|on|out)|direct/i },
  { keys: ["it_overview"], re: /it (desk|overview)|open tickets|asset stock|helpdesk (stats|overview)/i },
];

export function pickLoaders(text: string): string[] {
  const out = new Set<string>(["who_am_i", "what_can_i_do"]);
  for (const r of ROUTES) if (r.re.test(text)) r.keys.forEach((k) => out.add(k));
  return [...out];
}

const CAP = 6000;
/** Fetch what the question needs, as this person, and return it as one text block for the prompt. Anything their role may not read is left out. */
export async function gather(user: SessionUser, text: string): Promise<string> {
  const names = pickLoaders(text).filter((n) => !LOADERS[n].need || can(user.roles, LOADERS[n].need!));
  const parts = await Promise.all(names.map(async (n) => {
    try {
      let s = JSON.stringify(await LOADERS[n].run(user), null, 1);
      if (s.length > CAP) s = s.slice(0, CAP) + "\n…(shortened)";
      return `## ${n}\n${s}`;
    } catch (e) {
      console.error("[assistant data]", n, e instanceof Error ? e.message : e);
      return `## ${n}\n(could not be read right now)`;
    }
  }));
  return parts.join("\n\n");
}
