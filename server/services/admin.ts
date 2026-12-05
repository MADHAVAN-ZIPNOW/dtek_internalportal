import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit, badRequest, forbidden, notFound, notify } from "@/lib/api";
import { can, PERMISSIONS, ROLE_PERMISSIONS, type RoleKey } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";
import { toCsv } from "@/lib/utils";

export const ROLE_KEYS = ["EMPLOYEE", "MANAGER", "HR_ADMIN", "IT_ADMIN", "FINANCE_ADMIN", "SUPER_ADMIN"] as const;
const ROLE_NAMES: Record<RoleKey, string> = { EMPLOYEE: "Employee", MANAGER: "Manager", HR_ADMIN: "HR Admin", IT_ADMIN: "IT Admin", FINANCE_ADMIN: "Finance Admin", SUPER_ADMIN: "Super Admin" };
/** Only a Super Admin may hand out (or take away) these. */
const PRIVILEGED: RoleKey[] = ["SUPER_ADMIN", "HR_ADMIN", "IT_ADMIN", "FINANCE_ADMIN"];
const isSuper = (u: SessionUser) => u.roles.includes("SUPER_ADMIN");

/* ------------------------------------------------------------------ employees */

const empInclude = { roles: { include: { role: true } }, profile: { include: { department: true, designation: true, location: true, manager: { include: { user: { select: { id: true, name: true } } } } } } } satisfies Prisma.UserInclude;
type EmpRow = Prisma.UserGetPayload<{ include: typeof empInclude }>;

function shape(u: EmpRow) {
  const p = u.profile;
  return {
    id: u.id, name: u.name, email: u.email, status: u.status, lastLoginAt: u.lastLoginAt, roles: u.roles.map((r) => r.role.key as RoleKey),
    code: p?.employeeCode ?? "", phone: p?.phone ?? "", joinedOn: p?.joinedOn ?? null, isRemote: p?.isRemote ?? false,
    departmentId: p?.departmentId ?? "", department: p?.department.name ?? "", designationId: p?.designationId ?? "", designation: p?.designation.title ?? "",
    locationId: p?.locationId ?? "", location: p?.location.name ?? "", managerId: p?.manager?.user.id ?? "", manager: p?.manager?.user.name ?? "",
  };
}
export type EmployeeRow = ReturnType<typeof shape>;

export async function listEmployees() {
  const users = await db.user.findMany({ include: empInclude, orderBy: { name: "asc" } });
  return users.map(shape);
}
export async function getEmployee(id: string) {
  const u = await db.user.findUnique({ where: { id }, include: empInclude });
  if (!u) throw notFound("Employee not found.");
  const [reports, leave, recent] = await Promise.all([
    db.employeeProfile.findMany({ where: { managerId: u.profile?.id ?? "none" }, include: { user: { select: { id: true, name: true } }, designation: true } }),
    db.leaveBalance.findMany({ where: { userId: id, year: new Date().getFullYear() }, include: { leaveType: true } }),
    db.auditLog.findMany({ where: { entity: "Employee", entityId: id }, orderBy: { createdAt: "desc" }, take: 8, include: { actor: { select: { name: true } } } }),
  ]);
  return {
    ...shape(u),
    reports: reports.map((r) => ({ id: r.user.id, name: r.user.name, designation: r.designation.title })),
    leave: leave.map((b) => ({ type: b.leaveType.name, total: b.total, used: b.used })),
    history: recent.map((a) => ({ id: a.id, action: a.action, detail: a.detail, at: a.createdAt, actor: a.actor?.name ?? "System" })),
  };
}

const tempPassword = () => {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 12 }, () => chars[randomInt(chars.length)]).join("") + "#7";
};

function assertCanGrant(actor: SessionUser, roles: RoleKey[]) {
  if (!isSuper(actor) && roles.some((r) => PRIVILEGED.includes(r))) throw forbidden("Only a Super Admin can grant the Super Admin, HR Admin, IT Admin or Finance Admin role.");
}

/** Walks up the reporting chain so nobody ends up reporting (directly or not) to themselves. */
async function assertNoCycle(userId: string, managerUserId: string) {
  if (userId === managerUserId) throw badRequest("A person cannot be their own manager.", { managerId: "Choose someone else." });
  const up = (uid: string) => db.employeeProfile.findUnique({ where: { userId: uid }, select: { manager: { select: { userId: true } } } });
  let cur = await up(managerUserId);
  for (let i = 0; i < 50 && cur?.manager; i++) {
    if (cur.manager.userId === userId) throw badRequest("That would create a reporting loop.", { managerId: "This person already reports to the employee." });
    cur = await up(cur.manager.userId);
  }
}
async function profileIdOfUser(userId: string | null | undefined) {
  if (!userId) return null;
  const p = await db.employeeProfile.findUnique({ where: { userId }, select: { id: true } });
  if (!p) throw badRequest("The chosen manager does not exist.", { managerId: "Choose a valid manager." });
  return p.id;
}

const dateStr = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Enter a valid date.");
export const employeeInput = z.object({
  name: z.string().trim().min(2, "Enter the full name.").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  departmentId: z.string().min(1, "Choose a department."),
  designationId: z.string().min(1, "Choose a designation."),
  locationId: z.string().min(1, "Choose a location."),
  managerId: z.string().optional().nullable(),
  roles: z.array(z.enum(ROLE_KEYS)).default(["EMPLOYEE"]),
  joinedOn: dateStr.optional(),
  phone: z.string().max(30).optional(),
});
export type EmployeeInput = z.infer<typeof employeeInput>;

async function nextCode() {
  const all = await db.employeeProfile.findMany({ select: { employeeCode: true } });
  const max = all.reduce((m, p) => Math.max(m, Number(p.employeeCode.replace(/\D/g, "")) || 0), 1000);
  return `NX${max + 1}`;
}

async function createOne(actor: SessionUser, i: EmployeeInput, managerProfileId: string | null) {
  const roles = Array.from(new Set<RoleKey>(["EMPLOYEE", ...i.roles]));
  const password = tempPassword();
  const hash = await bcrypt.hash(password, 10);
  const [roleRows, leaveTypes] = await Promise.all([db.role.findMany({ where: { key: { in: roles } } }), db.leaveType.findMany({ where: { active: true } })]);
  const year = new Date().getFullYear();
  const code = await nextCode();
  const user = await db.user.create({
    data: {
      email: i.email, name: i.name, passwordHash: hash, onboarded: true,
      roles: { create: roleRows.map((r) => ({ roleId: r.id })) },
      profile: { create: { employeeCode: code, phone: i.phone ?? "", joinedOn: i.joinedOn ? new Date(i.joinedOn) : new Date(), departmentId: i.departmentId, designationId: i.designationId, locationId: i.locationId, managerId: managerProfileId } },
      leaveBalances: { create: leaveTypes.filter((t) => t.code !== "MP").map((t) => ({ leaveTypeId: t.id, year, total: t.annualQuota, used: 0 })) },
    },
  });
  await audit(actor, "employee.create", "Employee", user.id, `${i.name} <${i.email}> ${code} roles=${roles.join("+")}`);
  await notify(user.id, "Your account is ready", "Add your phone number and photo under My profile whenever you like.", "/profile").catch(() => undefined);
  return { id: user.id, code, password };
}

async function assertRefs(i: { departmentId: string; designationId: string; locationId: string }) {
  const [d, s, l] = await Promise.all([db.department.count({ where: { id: i.departmentId } }), db.designation.count({ where: { id: i.designationId } }), db.location.count({ where: { id: i.locationId } })]);
  const fields: Record<string, string> = {};
  if (!d) fields.departmentId = "Choose a valid department.";
  if (!s) fields.designationId = "Choose a valid designation.";
  if (!l) fields.locationId = "Choose a valid location.";
  if (Object.keys(fields).length) throw badRequest("Please check the highlighted fields.", fields);
}

export async function createEmployee(actor: SessionUser, i: EmployeeInput) {
  assertCanGrant(actor, i.roles);
  if (await db.user.findUnique({ where: { email: i.email } })) throw badRequest("An employee with this email already exists.", { email: "This email is already in use." });
  await assertRefs(i);
  const mgr = await profileIdOfUser(i.managerId);
  const r = await createOne(actor, i, mgr);
  return { id: r.id, employeeCode: r.code, tempPassword: r.password };
}

export const employeeUpdate = employeeInput.omit({ email: true, roles: true }).partial().extend({ isRemote: z.boolean().optional() });
export async function updateEmployee(actor: SessionUser, id: string, i: z.infer<typeof employeeUpdate>) {
  const cur = await db.user.findUnique({ where: { id }, include: { profile: true } });
  if (!cur?.profile) throw notFound("Employee not found.");
  await assertRefs({ departmentId: i.departmentId ?? cur.profile.departmentId, designationId: i.designationId ?? cur.profile.designationId, locationId: i.locationId ?? cur.profile.locationId });
  let managerId: string | null | undefined;
  if (i.managerId !== undefined) {
    if (i.managerId) await assertNoCycle(id, i.managerId);
    managerId = await profileIdOfUser(i.managerId);
  }
  await db.$transaction([
    ...(i.name ? [db.user.update({ where: { id }, data: { name: i.name } })] : []),
    db.employeeProfile.update({ where: { userId: id }, data: {
      ...(i.departmentId && { departmentId: i.departmentId }), ...(i.designationId && { designationId: i.designationId }), ...(i.locationId && { locationId: i.locationId }),
      ...(managerId !== undefined && { managerId }), ...(i.joinedOn && { joinedOn: new Date(i.joinedOn) }), ...(i.phone !== undefined && { phone: i.phone }), ...(i.isRemote !== undefined && { isRemote: i.isRemote }),
    } }),
  ]);
  await audit(actor, "employee.update", "Employee", id, `Updated ${Object.keys(i).join(", ")}`);
  return { ok: true };
}

export const transferInput = z.object({
  departmentId: z.string().min(1, "Choose a department."), locationId: z.string().min(1, "Choose a location."), managerId: z.string().nullable().optional(),
  note: z.string().trim().min(3, "Add a short note, for example the effective date and reason.").max(300),
});
export async function transferEmployee(actor: SessionUser, id: string, i: z.infer<typeof transferInput>) {
  const cur = await db.user.findUnique({ where: { id }, include: { profile: { include: { department: true, location: true } } } });
  if (!cur?.profile) throw notFound("Employee not found.");
  await assertRefs({ departmentId: i.departmentId, locationId: i.locationId, designationId: cur.profile.designationId });
  if (i.managerId) await assertNoCycle(id, i.managerId);
  const managerId = await profileIdOfUser(i.managerId);
  const [d, l] = await Promise.all([db.department.findUnique({ where: { id: i.departmentId } }), db.location.findUnique({ where: { id: i.locationId } })]);
  await db.employeeProfile.update({ where: { userId: id }, data: { departmentId: i.departmentId, locationId: i.locationId, managerId } });
  await audit(actor, "employee.transfer", "Employee", id, `${cur.profile.department.name}/${cur.profile.location.name} -> ${d?.name}/${l?.name}. ${i.note}`);
  await notify(id, "Your assignment has changed", `You now work in ${d?.name}, ${l?.name}. ${i.note}`, "/directory").catch(() => undefined);
  return { ok: true };
}

export async function setStatus(actor: SessionUser, id: string, status: "ACTIVE" | "ON_NOTICE" | "INACTIVE") {
  if (id === actor.uid && status !== "ACTIVE") throw badRequest("You cannot deactivate your own account.");
  const u = await db.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } });
  if (!u) throw notFound("Employee not found.");
  if (status !== "ACTIVE" && u.roles.some((r) => r.role.key === "SUPER_ADMIN")) {
    if (!isSuper(actor)) throw forbidden("Only a Super Admin can change a Super Admin's status.");
    if (status === "INACTIVE") {
      const supers = await db.user.count({ where: { status: { not: "INACTIVE" }, roles: { some: { role: { key: "SUPER_ADMIN" } } } } });
      if (supers <= 1) throw badRequest("This is the last active Super Admin and cannot be deactivated.");
    }
  }
  await db.user.update({ where: { id }, data: { status } });
  await audit(actor, status === "INACTIVE" ? "employee.deactivate" : status === "ACTIVE" ? "employee.reactivate" : "employee.notice", "Employee", id, `${u.email} -> ${status}`);
  return { ok: true, status };
}

/**
 * Permanently deletes an employee and everything that belongs to them (leave, attendance, tickets they raised, payslips, notifications...).
 * Super Admin only, never yourself, never another Super Admin (remove that role first), and never someone who has finance claims
 * (finance records are not hard-deleted: deactivate instead). The caller must type the employee's e-mail to confirm.
 * What other people own stays: announcements and documents they wrote move to the Super Admin doing the delete, tickets assigned to them
 * become unassigned, and their reports lose their manager. The audit entries they made are kept (shown as a removed user), and one
 * "employee.delete" entry records who was removed and by whom.
 */
export async function deleteEmployee(actor: SessionUser, id: string, confirmEmail: string) {
  if (!isSuper(actor)) throw forbidden("Only a Super Admin can permanently delete an employee.");
  if (id === actor.uid) throw badRequest("You cannot delete your own account.");
  const u = await db.user.findUnique({ where: { id }, include: { roles: { include: { role: true } }, profile: true } });
  if (!u) throw notFound("Employee not found.");
  if (u.roles.some((r) => r.role.key === "SUPER_ADMIN")) throw badRequest("This person is a Super Admin. Remove the Super Admin role first, then delete the account.");
  if (confirmEmail.trim().toLowerCase() !== u.email.toLowerCase()) throw badRequest("The e-mail you typed does not match.", { confirm: "Type the employee's e-mail exactly to confirm." });
  if (await db.expense.count({ where: { claimantId: id } })) throw badRequest("This person has finance expense claims, which are kept for the records. Deactivate the account instead.");

  const profileId = u.profile?.id;
  const counts = await db.$transaction(async (tx) => {
    const approvals = await tx.leaveApproval.deleteMany({ where: { approverId: id } });
    const comments = await tx.ticketComment.deleteMany({ where: { authorId: id } });
    const hr = await tx.hRRequest.updateMany({ where: { assigneeId: id }, data: { assigneeId: null } });
    const it = await tx.iTTicket.updateMany({ where: { assigneeId: id }, data: { assigneeId: null } });
    const ann = await tx.announcement.updateMany({ where: { authorId: id }, data: { authorId: actor.uid } });
    const docs = await tx.document.updateMany({ where: { uploadedById: id }, data: { uploadedById: actor.uid } });
    await tx.auditLog.updateMany({ where: { actorId: id }, data: { actorId: null } });
    const reports = profileId ? await tx.employeeProfile.updateMany({ where: { managerId: profileId }, data: { managerId: null } }) : { count: 0 };
    await tx.user.delete({ where: { id } });
    return { approvals: approvals.count, comments: comments.count, tickets: hr.count + it.count, content: ann.count + docs.count, reports: reports.count };
  }, { timeout: 30000 });

  await audit(actor, "employee.delete", "Employee", id, `Deleted ${u.name} <${u.email}> ${u.profile?.employeeCode ?? ""}; content handed over ${counts.content}, tickets unassigned ${counts.tickets}, reports without manager ${counts.reports}, approvals removed ${counts.approvals}, comments removed ${counts.comments}`);
  return { ok: true, ...counts };
}

/** Adds or removes one role. The single place every role change goes through. */
export async function changeRole(actor: SessionUser, userId: string, role: RoleKey, add: boolean) {
  assertCanGrant(actor, [role]);
  if (role === "EMPLOYEE") throw badRequest("Every person keeps the Employee role.");
  const [u, r] = await Promise.all([db.user.findUnique({ where: { id: userId }, include: { roles: { include: { role: true } } } }), db.role.findUnique({ where: { key: role } })]);
  if (!u) throw notFound("Employee not found.");
  if (!r) throw notFound("Role not found.");
  const has = u.roles.some((x) => x.role.key === role);
  if (add === has) return { ok: true, unchanged: true };
  if (!add && role === "SUPER_ADMIN") {
    const supers = await db.userRole.count({ where: { role: { key: "SUPER_ADMIN" }, user: { status: { not: "INACTIVE" } } } });
    if (supers <= 1) throw badRequest("At least one active Super Admin is required.");
    if (userId === actor.uid) throw badRequest("You cannot remove your own Super Admin role.");
  }
  if (add) await db.userRole.create({ data: { userId, roleId: r.id } });
  else await db.userRole.delete({ where: { userId_roleId: { userId, roleId: r.id } } });
  await audit(actor, add ? "role.grant" : "role.revoke", "Employee", userId, `${role} ${add ? "granted to" : "removed from"} ${u.email}`);
  await notify(userId, add ? "A role was added to your account" : "A role was removed from your account", ROLE_NAMES[role], "/dashboard").catch(() => undefined);
  return { ok: true };
}

/* -------- bulk import */
export const importRow = z.object({
  name: z.string().default(""), email: z.string().default(""), department: z.string().default(""), designation: z.string().default(""), location: z.string().default(""),
  manager_email: z.string().default(""), role: z.string().default(""), joined_on: z.string().default(""),
});
export const importInput = z.object({ rows: z.array(importRow).min(1, "The file has no rows.").max(500, "Import up to 500 rows at a time."), dryRun: z.boolean().default(false) });

export async function importEmployees(actor: SessionUser, rows: z.infer<typeof importRow>[], dryRun: boolean) {
  const [depts, desigs, locs, users] = await Promise.all([db.department.findMany(), db.designation.findMany(), db.location.findMany(), db.user.findMany({ select: { id: true, email: true } })]);
  const find = <T,>(list: T[], key: (x: T) => string, v: string) => list.find((x) => key(x).toLowerCase() === v.trim().toLowerCase());
  const emailToId = new Map(users.map((u) => [u.email.toLowerCase(), u.id]));
  const seen = new Set<string>();
  const batchEmails = new Set(rows.map((r) => r.email.trim().toLowerCase()));
  type Ok = { row: number; input: EmployeeInput; managerEmail: string };
  const good: Ok[] = [];
  const errors: { row: number; email: string; errors: string[] }[] = [];

  rows.forEach((r, idx) => {
    const n = idx + 1;
    const errs: string[] = [];
    const email = r.email.trim().toLowerCase();
    if (r.name.trim().length < 2) errs.push("name is required");
    if (!z.string().email().safeParse(email).success) errs.push("email is not valid");
    else if (emailToId.has(email)) errs.push("email already exists");
    else if (seen.has(email)) errs.push("email is duplicated in the file");
    seen.add(email);
    const d = find(depts, (x) => x.name, r.department); if (!d) errs.push(`unknown department "${r.department}"`);
    const s = find(desigs, (x) => x.title, r.designation); if (!s) errs.push(`unknown designation "${r.designation}"`);
    const l = find(locs, (x) => x.name, r.location); if (!l) errs.push(`unknown location "${r.location}"`);
    const mEmail = r.manager_email.trim().toLowerCase();
    if (mEmail && !emailToId.has(mEmail) && !batchEmails.has(mEmail)) errs.push(`manager "${mEmail}" not found`);
    if (mEmail && mEmail === email) errs.push("a person cannot be their own manager");
    const roleKey = (r.role.trim().toUpperCase().replace(/[\s-]+/g, "_") || "EMPLOYEE") as RoleKey;
    if (!ROLE_KEYS.includes(roleKey)) errs.push(`unknown role "${r.role}"`);
    else if (!isSuper(actor) && PRIVILEGED.includes(roleKey)) errs.push("only a Super Admin can import this role");
    let joined: string | undefined;
    if (r.joined_on.trim()) {
      const t = Date.parse(r.joined_on.trim());
      if (Number.isNaN(t)) errs.push("joined_on is not a valid date (use YYYY-MM-DD)"); else joined = new Date(t).toISOString();
    }
    if (errs.length) errors.push({ row: n, email, errors: errs });
    else good.push({ row: n, managerEmail: mEmail, input: { name: r.name.trim(), email, departmentId: d!.id, designationId: s!.id, locationId: l!.id, roles: [roleKey], joinedOn: joined } });
  });

  if (dryRun) return { dryRun: true, valid: good.length, errors, created: [] as { row: number; email: string; tempPassword: string }[] };

  const created: { row: number; email: string; tempPassword: string; id: string }[] = [];
  for (const g of good) {
    try {
      const r = await createOne(actor, g.input, null);
      created.push({ row: g.row, email: g.input.email, tempPassword: r.password, id: r.id });
      emailToId.set(g.input.email, r.id);
    } catch {
      errors.push({ row: g.row, email: g.input.email, errors: ["could not be created"] });
    }
  }
  for (const g of good) {   // second pass: managers may be people created in this same file
    const c = created.find((x) => x.email === g.input.email);
    const mid = g.managerEmail ? emailToId.get(g.managerEmail) : undefined;
    if (!c || !mid) continue;
    try { await assertNoCycle(c.id, mid); await db.employeeProfile.update({ where: { userId: c.id }, data: { managerId: await profileIdOfUser(mid) } }); }
    catch { errors.push({ row: g.row, email: g.input.email, errors: ["created, but the manager link was skipped (reporting loop)"] }); }
  }
  await audit(actor, "employee.import", "Employee", "", `Imported ${created.length} of ${rows.length} rows`);
  return { dryRun: false, valid: good.length, errors: errors.sort((a, b) => a.row - b.row), created: created.map((c) => ({ row: c.row, email: c.email, tempPassword: c.tempPassword })) };
}

/* ------------------------------------------------------------------ org */

export const ORG_KINDS = ["departments", "designations", "locations"] as const;
export type OrgKind = (typeof ORG_KINDS)[number];
const orgSchemas = {
  departments: z.object({ name: z.string().trim().min(2, "Enter a name.").max(60), code: z.string().trim().toUpperCase().min(2, "Enter a short code.").max(8), headId: z.string().nullable().optional() }),
  designations: z.object({ title: z.string().trim().min(2, "Enter a title.").max(60), level: z.coerce.number().int().min(1, "Level is 1 to 12.").max(12, "Level is 1 to 12.") }),
  locations: z.object({ name: z.string().trim().min(2, "Enter a name.").max(60), city: z.string().trim().min(2, "Enter a city.").max(60), address: z.string().trim().max(200).default("") }),
};
export const orgSchema = (kind: string) => {
  if (!(ORG_KINDS as readonly string[]).includes(kind)) throw notFound("Unknown list.");
  return orgSchemas[kind as OrgKind];
};

export async function orgOverview() {
  const [departments, designations, locations, people, reportCounts] = await Promise.all([
    db.department.findMany({ include: { _count: { select: { employees: true } } }, orderBy: { name: "asc" } }),
    db.designation.findMany({ include: { _count: { select: { employees: true } } }, orderBy: [{ level: "asc" }, { title: "asc" }] }),
    db.location.findMany({ include: { _count: { select: { employees: true, holidays: true } } }, orderBy: { name: "asc" } }),
    db.user.findMany({ where: { status: { not: "INACTIVE" } }, select: { id: true, name: true, email: true, profile: { select: { id: true } } }, orderBy: { name: "asc" } }),
    db.employeeProfile.groupBy({ by: ["managerId"], where: { managerId: { not: null } }, _count: true }),
  ]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const countByProfile = new Map(reportCounts.map((r) => [r.managerId, r._count]));
  return {
    departments: departments.map((d) => ({ id: d.id, name: d.name, code: d.code, headId: d.headId ?? "", head: d.headId ? names.get(d.headId) ?? "" : "", count: d._count.employees })),
    designations: designations.map((d) => ({ id: d.id, title: d.title, level: d.level, count: d._count.employees })),
    locations: locations.map((l) => ({ id: l.id, name: l.name, city: l.city, address: l.address, count: l._count.employees, holidays: l._count.holidays })),
    people: people.map((p) => ({ id: p.id, name: p.name, email: p.email, reports: p.profile ? countByProfile.get(p.profile.id) ?? 0 : 0 })),
  };
}

export async function orgSave(actor: SessionUser, kind: OrgKind, id: string | null, data: Record<string, unknown>) {
  try {
    const model = db[kind === "departments" ? "department" : kind === "designations" ? "designation" : "location"] as unknown as { create: (a: unknown) => Promise<{ id: string }>; update: (a: unknown) => Promise<{ id: string }> };
    if (kind === "departments" && data.headId && !(await db.user.count({ where: { id: data.headId as string } }))) throw badRequest("Choose a valid department head.", { headId: "Choose a valid person." });
    const row = id ? await model.update({ where: { id }, data }) : await model.create({ data });
    await audit(actor, id ? "org.update" : "org.create", kind, row.id, JSON.stringify(data));
    return { id: row.id };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "P2002") throw badRequest("That name or code is already in use.", { name: "Already in use.", title: "Already in use.", code: "Already in use." });
    if (code === "P2025") throw notFound("Not found.");
    throw e;
  }
}

export async function orgDelete(actor: SessionUser, kind: OrgKind, id: string) {
  const gone = () => { throw notFound(); };
  if (kind === "departments") {
    const n = await db.employeeProfile.count({ where: { departmentId: id } });
    if (n) throw badRequest(`This department has ${n} employee${n === 1 ? "" : "s"}. Transfer them first, then delete it.`);
    await db.department.delete({ where: { id } }).catch(gone);
  } else if (kind === "designations") {
    const n = await db.employeeProfile.count({ where: { designationId: id } });
    if (n) throw badRequest(`This designation is held by ${n} employee${n === 1 ? "" : "s"}. Change their designation first, then delete it.`);
    await db.designation.delete({ where: { id } }).catch(gone);
  } else {
    const [n, h] = await Promise.all([db.employeeProfile.count({ where: { locationId: id } }), db.holiday.count({ where: { locationId: id } })]);
    if (n) throw badRequest(`This location has ${n} employee${n === 1 ? "" : "s"}. Transfer them first, then delete it.`);
    if (h) throw badRequest(`This location is used by ${h} holiday${h === 1 ? "" : "s"}. Remove or move them first.`);
    await db.location.delete({ where: { id } }).catch(gone);
  }
  await audit(actor, "org.delete", kind, id);
  return { ok: true };
}

export const reassignInput = z.object({ fromUserId: z.string().min(1, "Choose the current manager."), toUserId: z.string().min(1, "Choose the new manager.") });
export async function reassignReports(actor: SessionUser, fromUserId: string, toUserId: string) {
  if (fromUserId === toUserId) throw badRequest("Choose two different people.");
  const [from, to] = await Promise.all([db.employeeProfile.findUnique({ where: { userId: fromUserId } }), db.employeeProfile.findUnique({ where: { userId: toUserId } })]);
  if (!from || !to) throw notFound("Person not found.");
  const moving = await db.employeeProfile.findMany({ where: { managerId: from.id, id: { not: to.id } }, select: { userId: true } });
  for (const m of moving) {
    await assertNoCycle(m.userId, toUserId).catch(() => { throw badRequest("The new manager sits below one of these reports, which would create a reporting loop."); });
  }
  const toIsReport = to.managerId === from.id;
  const r = await db.employeeProfile.updateMany({ where: { managerId: from.id, id: { not: to.id } }, data: { managerId: to.id } });
  if (toIsReport) await db.employeeProfile.update({ where: { id: to.id }, data: { managerId: from.managerId } });
  await audit(actor, "org.reassign", "Employee", fromUserId, `${r.count} reports moved to ${toUserId}`);
  return { moved: r.count };
}

/* ------------------------------------------------------------------ roles */

export async function rolesOverview() {
  const [roles, users] = await Promise.all([
    db.role.findMany({ include: { permissions: { include: { permission: true } } } }),
    db.user.findMany({ select: { id: true, name: true, email: true, status: true, roles: { include: { role: true } } }, orderBy: { name: "asc" } }),
  ]);
  const permKeys = Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[];
  return {
    permissions: permKeys.map((k) => ({ key: k, label: PERMISSIONS[k] })),
    roles: ROLE_KEYS.map((k) => {
      const row = roles.find((r) => r.key === k);
      const dbPerms = new Set(row?.permissions.map((p) => p.permission.key) ?? []);
      const code = new Set<string>(ROLE_PERMISSIONS[k]);
      return {
        key: k, name: row?.name ?? ROLE_NAMES[k], description: row?.description ?? "", permissions: [...code],
        inSync: dbPerms.size === code.size && [...code].every((p) => dbPerms.has(p)),
        users: users.filter((u) => u.roles.some((r) => r.role.key === k)).map((u) => ({ id: u.id, name: u.name, email: u.email, status: u.status })),
      };
    }),
    people: users.map((u) => ({ id: u.id, name: u.name, email: u.email, roles: u.roles.map((r) => r.role.key as RoleKey) })),
  };
}

/* ------------------------------------------------------------------ audit */

export async function auditQuery(q: URLSearchParams, take: number, skip: number) {
  const and: Prisma.AuditLogWhereInput[] = [];
  const text = q.get("q")?.trim(); const action = q.get("action"); const entity = q.get("entity"); const actor = q.get("actor")?.trim();
  const from = q.get("from"); const to = q.get("to");
  if (text) and.push({ OR: [{ detail: { contains: text, mode: "insensitive" } }, { action: { contains: text, mode: "insensitive" } }, { entity: { contains: text, mode: "insensitive" } }, { entityId: text }] });
  if (action) and.push({ action });
  if (entity) and.push({ entity });
  if (actor) and.push({ actor: { is: { OR: [{ name: { contains: actor, mode: "insensitive" } }, { email: { contains: actor, mode: "insensitive" } }] } } });
  const range: Prisma.DateTimeFilter = {};
  if (from && !Number.isNaN(Date.parse(from))) range.gte = new Date(from);
  if (to && !Number.isNaN(Date.parse(to))) range.lt = new Date(new Date(to).getTime() + 86400000);
  if (range.gte || range.lt) and.push({ createdAt: range });
  const where: Prisma.AuditLogWhereInput = and.length ? { AND: and } : {};
  const [items, total] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take, skip, include: { actor: { select: { name: true, email: true } } } }),
    db.auditLog.count({ where }),
  ]);
  return { items: items.map((a) => ({ id: a.id, at: a.createdAt, action: a.action, entity: a.entity, entityId: a.entityId, detail: a.detail, actor: a.actor?.name ?? "System", actorEmail: a.actor?.email ?? "" })), total };
}
export async function auditFacets() {
  const [a, e] = await Promise.all([db.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } }), db.auditLog.findMany({ distinct: ["entity"], select: { entity: true }, orderBy: { entity: "asc" } })]);
  return { actions: a.map((x) => x.action), entities: e.map((x) => x.entity) };
}

/* ------------------------------------------------------------------ settings */

export const FEATURES = ["learning", "careers", "events", "attendance"] as const;
export const INTEGRATIONS = [
  { key: "sso", name: "Single sign-on (SSO)", text: "Sign in with Microsoft Entra ID, Okta or Google Workspace.", env: ["SSO_ISSUER_URL", "SSO_CLIENT_ID", "SSO_CLIENT_SECRET"] },
  { key: "hrms", name: "HRMS", text: "Sync employees, departments and leave from your HR system.", env: ["HRMS_BASE_URL", "HRMS_API_KEY"] },
  { key: "payroll", name: "Payroll", text: "Import payslips and tax documents from your payroll provider.", env: ["PAYROLL_BASE_URL", "PAYROLL_API_KEY"] },
  { key: "itsm", name: "ITSM", text: "Mirror IT tickets and assets with ServiceNow, Jira Service Management or Freshservice.", env: ["ITSM_BASE_URL", "ITSM_API_TOKEN"] },
];

export async function getSettings() {
  const rows = await db.systemSetting.findMany();
  const m = new Map(rows.map((r) => [r.key, r.value]));
  return {
    brand: { name: m.get("brand.name") ?? "Nexora Technologies", accent: m.get("brand.accent") ?? "#4f46e5" },
    features: Object.fromEntries(FEATURES.map((f) => [f, (m.get(`feature.${f}`) ?? "true") !== "false"])) as Record<(typeof FEATURES)[number], boolean>,
    sessionIdleMinutes: Number(m.get("session.idleMinutes") ?? "30"),
    integrations: INTEGRATIONS.map((i) => ({ key: i.key, name: i.name, text: i.text, env: i.env, configured: i.env.every((e) => !!process.env[e]) })),
  };
}
export const settingsInput = z.object({
  brand: z.object({ name: z.string().trim().min(2, "Enter a company name.").max(60), accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour such as #4f46e5.") }),
  features: z.object({ learning: z.boolean(), careers: z.boolean(), events: z.boolean(), attendance: z.boolean() }),
  sessionIdleMinutes: z.coerce.number().int().min(5, "Between 5 and 480 minutes.").max(480, "Between 5 and 480 minutes."),
});
export async function saveSettings(actor: SessionUser, s: z.infer<typeof settingsInput>) {
  const before = await getSettings();
  const entries: [string, string][] = [
    ["brand.name", s.brand.name], ["brand.accent", s.brand.accent.toLowerCase()], ["session.idleMinutes", String(s.sessionIdleMinutes)],
    ...FEATURES.map((f) => [`feature.${f}`, String(s.features[f])] as [string, string]),
  ];
  await db.$transaction(entries.map(([key, value]) => db.systemSetting.upsert({ where: { key }, update: { value }, create: { key, value } })));
  const changed: string[] = [];
  if (before.brand.name !== s.brand.name) changed.push(`brand.name=${s.brand.name}`);
  if (before.brand.accent.toLowerCase() !== s.brand.accent.toLowerCase()) changed.push(`brand.accent=${s.brand.accent}`);
  if (before.sessionIdleMinutes !== s.sessionIdleMinutes) changed.push(`session.idleMinutes=${s.sessionIdleMinutes}`);
  for (const f of FEATURES) if (before.features[f] !== s.features[f]) changed.push(`feature.${f}=${s.features[f]}`);
  await audit(actor, "settings.update", "Settings", "", changed.join("; ") || "No changes");
  return getSettings();
}

/* ------------------------------------------------------------------ reports */

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
function lastMonths(n: number) {
  const out: { key: string; label: string; start: Date }[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); out.push({ key: monthKey(d), label: d.toLocaleString("en", { month: "short" }), start: d }); }
  return out;
}
const STATUSES = ["OPEN", "IN_PROGRESS", "ON_HOLD", "RESOLVED", "CLOSED"] as const;
function stack(rows: { category: string; status: string }[]) {
  const by = new Map<string, Record<string, number | string>>();
  for (const r of rows) {
    const o = by.get(r.category) ?? { name: r.category.charAt(0) + r.category.slice(1).toLowerCase(), ...Object.fromEntries(STATUSES.map((s) => [s, 0])) };
    o[r.status] = (o[r.status] as number) + 1;
    by.set(r.category, o);
  }
  return [...by.values()];
}
const tally = (names: string[]) => Object.entries(names.reduce<Record<string, number>>((a, k) => ((a[k] = (a[k] ?? 0) + 1), a), {})).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);

export async function reports(user: SessionUser) {
  const hr = can(user.roles, "hr.manage");
  const it = can(user.roles, "it.manage");
  const months = lastMonths(6);
  const since = months[0]!.start;
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const out: Record<string, unknown> = { sections: { hr, it }, generatedAt: new Date() };
  const kpis: Record<string, number> = {};

  if (hr) {
    const [status, people, leave, reqs, openReq, pendingLeave, joiners] = await Promise.all([
      db.user.groupBy({ by: ["status"], _count: true }),
      db.employeeProfile.findMany({ where: { user: { status: { not: "INACTIVE" } } }, select: { department: { select: { name: true } }, location: { select: { name: true } } } }),
      db.leaveRequest.findMany({ where: { startDate: { gte: since }, status: { not: "CANCELLED" } }, select: { startDate: true, days: true } }),
      db.hRRequest.findMany({ select: { category: true, status: true } }),
      db.hRRequest.count({ where: { status: { in: ["OPEN", "IN_PROGRESS", "ON_HOLD"] } } }),
      db.leaveRequest.count({ where: { status: "PENDING" } }),
      db.employeeProfile.count({ where: { joinedOn: { gte: monthStart } } }),
    ]);
    const n = (s: string) => status.find((x) => x.status === s)?._count ?? 0;
    Object.assign(kpis, { headcount: n("ACTIVE") + n("ON_NOTICE"), active: n("ACTIVE"), onNotice: n("ON_NOTICE"), openRequests: openReq, pendingLeave, newJoiners: joiners });
    out.byDepartment = tally(people.map((p) => p.department.name));
    out.byLocation = tally(people.map((p) => p.location.name));
    out.leaveTrend = months.map((m) => {
      const inM = leave.filter((l) => monthKey(l.startDate) === m.key);
      return { month: m.label, requests: inM.length, days: inM.reduce((s, l) => s + l.days, 0) };
    });
    out.requestStatus = stack(reqs);
  }
  if (it) {
    const [recent, open, all] = await Promise.all([
      db.iTTicket.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
      db.iTTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS", "ON_HOLD"] } } }),
      db.iTTicket.findMany({ select: { category: true, status: true } }),
    ]);
    kpis.openTickets = open;
    out.ticketVolume = months.map((m) => ({ month: m.label, tickets: recent.filter((t) => monthKey(t.createdAt) === m.key).length }));
    out.ticketStatus = stack(all);
  }
  out.kpis = kpis;
  if (can(user.roles, "audit.view")) {
    const recent = await db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { actor: { select: { name: true } } } });
    out.recentAudit = recent.map((a) => ({ id: a.id, at: a.createdAt, action: a.action, entity: a.entity, detail: a.detail, actor: a.actor?.name ?? "System" }));
  }
  return out;
}

/* ------------------------------------------------------------------ export */

/** CSV cells that start with = + - @ are prefixed so a spreadsheet never runs them as a formula. */
const safe = (rows: Record<string, unknown>[]) => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v])));
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : "");

export const EXPORT_NEEDS = { employees: "employees.manage", leave: "hr.manage", tickets: "it.manage", requests: "hr.manage", audit: "audit.view" } as const;
export type ExportEntity = keyof typeof EXPORT_NEEDS;

export async function exportCsv(entity: ExportEntity, q: URLSearchParams) {
  let rows: Record<string, unknown>[] = [];
  if (entity === "employees") {
    rows = (await listEmployees()).map((e) => ({ code: e.code, name: e.name, email: e.email, status: e.status, department: e.department, designation: e.designation, location: e.location, manager: e.manager, roles: e.roles.join(" "), joined_on: iso(e.joinedOn).slice(0, 10) }));
  } else if (entity === "leave") {
    const l = await db.leaveRequest.findMany({ include: { user: { select: { name: true, email: true } }, leaveType: true }, orderBy: { createdAt: "desc" }, take: 20000 });
    rows = l.map((x) => ({ employee: x.user.name, email: x.user.email, type: x.leaveType.name, start: iso(x.startDate).slice(0, 10), end: iso(x.endDate).slice(0, 10), days: x.days, status: x.status, reason: x.reason, applied_on: iso(x.createdAt) }));
  } else if (entity === "tickets" || entity === "requests") {
    const include = { requester: { select: { name: true } }, assignee: { select: { name: true } } };
    const t = entity === "tickets" ? await db.iTTicket.findMany({ include, orderBy: { createdAt: "desc" }, take: 20000 }) : await db.hRRequest.findMany({ include, orderBy: { createdAt: "desc" }, take: 20000 });
    rows = t.map((x) => ({ code: x.code, subject: x.subject, category: x.category, priority: x.priority, status: x.status, requester: x.requester.name, assignee: x.assignee?.name ?? "", created: iso(x.createdAt), due: iso(x.dueAt) }));
  } else {
    const aq = new URLSearchParams(q); aq.delete("entity");   // `entity` names the export; the audit entity filter travels as filterEntity
    if (q.get("filterEntity")) aq.set("entity", q.get("filterEntity")!);
    const a = await auditQuery(aq, 20000, 0);
    rows = a.items.map((x) => ({ time: iso(x.at), actor: x.actor, actor_email: x.actorEmail, action: x.action, entity: x.entity, entity_id: x.entityId, detail: x.detail }));
  }
  return toCsv(safe(rows)) || "no data\n";
}
