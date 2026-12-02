import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { getSession, type SessionUser } from "./session";
import { can, type Permission } from "./rbac";
import { db } from "./db";

/** Errors with a safe message and an HTTP status. Everything else becomes a plain 500 (never leaking internals). */
export class HttpError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) {
    super(message);
  }
}
export const forbidden = (m = "You do not have access to this.") => new HttpError(403, m);
export const notFound = (m = "Not found.") => new HttpError(404, m);
export const badRequest = (m: string, fields?: Record<string, string>) => new HttpError(400, m, fields);

type Ctx<P> = { user: SessionUser; req: NextRequest; params: P; body: unknown; query: URLSearchParams };
type Opts<B> = { need?: Permission | Permission[]; body?: ZodType<B> };

/**
 * One wrapper for every API route: signs the caller in, checks the permission, validates the body with zod, and turns errors into a clean JSON answer.
 *   export const POST = route({ need: "leave.apply", body: schema }, async ({ user, body }) => ...)
 */
export function route<B = unknown, P = Record<string, string>>(opts: Opts<B>, fn: (c: Ctx<P> & { body: B }) => Promise<unknown>) {
  return async (req: NextRequest, ctx: { params: Promise<P> }) => {
    try {
      const user = await getSession();
      if (!user) throw new HttpError(401, "Please sign in again.");
      if (opts.need) {
        const needs = Array.isArray(opts.need) ? opts.need : [opts.need];
        if (!needs.some((n) => can(user.roles, n))) throw forbidden();
      }
      let body: unknown = undefined;
      if (opts.body) {
        const raw = await req.json().catch(() => ({}));
        body = opts.body.parse(raw);
      }
      const out = await fn({ user, req, params: await ctx.params, body: body as B, query: req.nextUrl.searchParams });
      if (out instanceof Response) return out;
      return NextResponse.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message, fields: e.fields }, { status: e.status });
      if (e instanceof ZodError) {
        const fields: Record<string, string> = {};
        for (const i of e.issues) fields[i.path.join(".") || "_"] = i.message;
        return NextResponse.json({ error: "Please check the highlighted fields.", fields }, { status: 400 });
      }
      console.error("API error", e);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  };
}

/** Page size and offset from ?page=&size= . */
export function paging(q: URLSearchParams, max = 100) {
  const size = Math.min(max, Math.max(1, Number(q.get("size")) || 10));
  const page = Math.max(1, Number(q.get("page")) || 1);
  return { take: size, skip: (page - 1) * size, page, size };
}

/** Writes an audit-log entry for a sensitive action. */
export async function audit(user: SessionUser | null, action: string, entity: string, entityId = "", detail = "") {
  await db.auditLog.create({ data: { actorId: user?.uid ?? null, action, entity, entityId, detail: detail.slice(0, 500) } }).catch(() => undefined);
}

/** In-app notification (and the place where an email would be sent in production). */
export async function notify(userId: string, title: string, body = "", href = "", kind = "info") {
  const u = await db.user.findUnique({ where: { id: userId }, select: { notificationPrefs: true } });
  const prefs = (u?.notificationPrefs ?? {}) as { inApp?: boolean };
  if (prefs.inApp === false) return;
  await db.notification.create({ data: { userId, title, body, href, kind } });
  if (process.env.NODE_ENV !== "test") console.log(`[email placeholder] to=${userId} subject="${title}"`);
}

/** Employees that report (directly) to this user. */
export async function reportIds(managerUserId: string) {
  const me = await db.employeeProfile.findUnique({ where: { userId: managerUserId }, select: { id: true } });
  if (!me) return [];
  const rows = await db.employeeProfile.findMany({ where: { managerId: me.id }, select: { userId: true } });
  return rows.map((r) => r.userId);
}
