/**
 * Read-only tools the assistant may call. Every tool runs as the SIGNED-IN person: it only calls the same permission-checked service code the
 * pages use, and a tool is only offered when the person's role allows it (checked again inside the handler). The model can never see more than this login can.
 */
import { tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { can } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";
import { LOADERS } from "./loaders";

export const SERVER_NAME = "portal";
const MAX_CHARS = 7000;
const ok = (data: unknown) => {
  let text = JSON.stringify(data, null, 1);
  if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS) + "\n…(shortened)";
  return { content: [{ type: "text" as const, text }] };
};
const denied = () => ({ content: [{ type: "text" as const, text: "You do not have access to this." }], isError: true });

const YEAR = { year: z.number().int().min(2020).max(2100).optional() };
const MONTH = { year: z.number().int().min(2020).max(2100), month: z.number().int().min(1).max(12) };
const DESC: Record<string, [string, z.ZodRawShape]> = {
  who_am_i: ["The signed-in person: name, roles, department, designation, location, manager.", {}],
  what_can_i_do: ["What this person's role may do in the portal: permissions and the menu pages they can open.", {}],
  my_leave_balances: ["This person's leave balances for a year (total, used, pending, available per leave type).", YEAR],
  my_leave_requests: ["This person's recent leave and work-from-home requests with status and approvers.", {}],
  holidays: ["Company holidays for a year that apply to this person's location (optional ones are marked).", YEAR],
  my_attendance: ["This person's attendance for a month: daily status and a summary.", MONTH],
  my_requests: ["This person's own IT tickets and HR requests (latest 10 of each).", {}],
  my_assets: ["Company equipment assigned to or requested by this person.", {}],
  documents_i_can_read: ["Titles of documents and policies this person is allowed to read (latest 25).", {}],
  announcements: ["Current company announcements (latest 8).", {}],
  my_team: ["The people who report to this person, with today's status (in office, WFH, on leave).", {}],
  team_pending_leave: ["Pending leave requests from this manager's own team.", {}],
  it_overview: ["IT desk overview (open tickets and assets) for IT admins.", {}],
};

export function buildTools(user: SessionUser) {
  const allowed = Object.entries(LOADERS).filter(([, l]) => !l.need || can(user.roles, l.need));
  const defs = allowed.map(([name, l]) => {
    const [description, shape] = DESC[name];
    return tool(name, description, shape, async (a) => {
      if (l.need && !can(user.roles, l.need)) return denied();
      try { return ok(await l.run(user, a as { year?: number; month?: number })); } catch (e) { console.error("[assistant tool]", name, e instanceof Error ? e.message : e); return { content: [{ type: "text" as const, text: "That information could not be read right now." }], isError: true }; }
    }, { annotations: { readOnlyHint: true } });
  });
  const server = createSdkMcpServer({ name: SERVER_NAME, version: "1.0.0", tools: defs });
  const names = allowed.map(([name]) => `mcp__${SERVER_NAME}__${name}`);
  return { server, names };
}
