import { db } from "@/lib/db";
import { badRequest, notFound } from "@/lib/api";
import { can } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";
import { keyOf } from "@/features/leave/dates";

const include = {
  user: { select: { id: true, name: true, email: true, status: true, roles: { select: { role: { select: { key: true } } } } } },
  department: true, designation: true, location: true,
  manager: { select: { id: true, user: { select: { name: true } }, designation: { select: { title: true } }, photoUrl: true } },
} as const;

type Row = Awaited<ReturnType<typeof loadOne>>;
const loadOne = (id: string) => db.employeeProfile.findUnique({ where: { id }, include });

const isHrViewer = (u: SessionUser) => can(u.roles, "hr.manage") || can(u.roles, "employees.manage");

/** Privacy rules live here: phone only when the person allows it (or HR/self), emergency contact only to HR/self, personal email to HR/self. */
function shape(p: NonNullable<Row>, viewer: SessionUser) {
  const self = p.userId === viewer.uid;
  const hr = isHrViewer(viewer);
  return {
    id: p.id, userId: p.userId, name: p.user.name, email: p.user.email, employeeCode: p.employeeCode, photoUrl: p.photoUrl, status: p.user.status,
    department: p.department.name, departmentId: p.departmentId, designation: p.designation.title, designationId: p.designationId,
    location: p.location.name, city: p.location.city, locationId: p.locationId, isRemote: p.isRemote, joinedOn: keyOf(p.joinedOn), bio: p.bio,
    roles: p.user.roles.map((r) => r.role.key),
    manager: p.manager ? { id: p.manager.id, name: p.manager.user.name, designation: p.manager.designation.title, photoUrl: p.manager.photoUrl } : null,
    phone: self || hr || p.showPhone ? p.phone : null, phoneHidden: !(self || hr || p.showPhone) && !!p.phone,
    emergencyContact: self || hr ? p.emergencyContact : null, personalEmail: self || hr ? p.personalEmail : null, showPhone: self ? p.showPhone : undefined,
  };
}

export async function meta() {
  const [departments, locations, designations] = await Promise.all([
    db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.location.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.designation.findMany({ orderBy: { level: "desc" }, select: { id: true, title: true } }),
  ]);
  return { departments, locations, designations };
}

export async function directory(viewer: SessionUser, q: { search?: string; departmentId?: string; locationId?: string; designationId?: string; take: number; skip: number }) {
  const where = {
    user: { status: { not: "INACTIVE" as const } },
    ...(q.departmentId ? { departmentId: q.departmentId } : {}), ...(q.locationId ? { locationId: q.locationId } : {}), ...(q.designationId ? { designationId: q.designationId } : {}),
    ...(q.search ? { OR: [{ user: { name: { contains: q.search, mode: "insensitive" as const } } }, { user: { email: { contains: q.search, mode: "insensitive" as const } } }, { employeeCode: { contains: q.search, mode: "insensitive" as const } }, { designation: { title: { contains: q.search, mode: "insensitive" as const } } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db.employeeProfile.count({ where }),
    db.employeeProfile.findMany({ where, include, orderBy: { user: { name: "asc" } }, take: q.take, skip: q.skip }),
  ]);
  return { total, items: rows.map((r) => shape(r as NonNullable<Row>, viewer)) };
}

export async function profile(viewer: SessionUser, id: string) {
  const p = await loadOne(id);
  if (!p || p.user.status === "INACTIVE" && !isHrViewer(viewer)) throw notFound("Employee not found.");
  const chain: { id: string; name: string; designation: string; photoUrl: string }[] = [];
  let cur = p.managerId;
  for (let i = 0; cur && i < 12; i++) {
    const m = await db.employeeProfile.findUnique({ where: { id: cur }, select: { id: true, managerId: true, photoUrl: true, user: { select: { name: true } }, designation: { select: { title: true } } } });
    if (!m) break;
    chain.unshift({ id: m.id, name: m.user.name, designation: m.designation.title, photoUrl: m.photoUrl });
    cur = m.managerId;
  }
  const [reports, skills] = await Promise.all([
    db.employeeProfile.findMany({ where: { managerId: id, user: { status: { not: "INACTIVE" } } }, select: { id: true, photoUrl: true, user: { select: { name: true } }, designation: { select: { title: true } } }, orderBy: { user: { name: "asc" } } }),
    db.userSkill.findMany({ where: { userId: p.userId }, orderBy: { level: "desc" }, select: { skill: true, level: true } }),
  ]);
  return {
    ...shape(p, viewer), chain,
    reports: reports.map((r) => ({ id: r.id, name: r.user.name, designation: r.designation.title, photoUrl: r.photoUrl })),
    skills,
  };
}

export async function orgChart() {
  const rows = await db.employeeProfile.findMany({
    where: { user: { status: { not: "INACTIVE" } } },
    select: { id: true, managerId: true, photoUrl: true, department: { select: { id: true, name: true } }, designation: { select: { title: true, level: true } }, location: { select: { name: true } }, user: { select: { name: true } } },
    orderBy: [{ designation: { level: "desc" } }, { user: { name: "asc" } }],
  });
  const byDept = new Map<string, { id: string; name: string; people: { id: string; name: string; designation: string; photoUrl: string; managerId: string | null; location: string }[] }>();
  for (const r of rows) {
    const d = byDept.get(r.department.id) ?? { id: r.department.id, name: r.department.name, people: [] };
    d.people.push({ id: r.id, name: r.user.name, designation: r.designation.title, photoUrl: r.photoUrl, managerId: r.managerId, location: r.location.name });
    byDept.set(r.department.id, d);
  }
  return { departments: [...byDept.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}

/* ---------- my profile ---------- */
export async function myProfile(viewer: SessionUser) {
  const p = await db.employeeProfile.findUnique({ where: { userId: viewer.uid }, select: { id: true } });
  if (!p) throw notFound("Your employee profile was not found.");
  return profile(viewer, p.id);
}

export async function updateMyProfile(viewer: SessionUser, d: { phone?: string; bio?: string; emergencyContact?: string; showPhone?: boolean; photoUrl?: string; skills?: { skill: string; level: number }[] }) {
  const { skills, ...rest } = d;
  if (rest.phone !== undefined && rest.phone && !/^[+\d][\d\s()-]{6,18}$/.test(rest.phone)) throw badRequest("Enter a valid phone number.", { phone: "Enter a valid phone number." });
  const p = await db.employeeProfile.findUnique({ where: { userId: viewer.uid } });
  if (!p) throw notFound("Your employee profile was not found.");
  await db.$transaction(async (tx) => {
    if (Object.keys(rest).length) await tx.employeeProfile.update({ where: { id: p.id }, data: rest });
    if (skills) {
      const seen = new Set<string>();
      const clean = skills.filter((s) => { const k = s.skill.trim().toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
      await tx.userSkill.deleteMany({ where: { userId: viewer.uid } });
      if (clean.length) await tx.userSkill.createMany({ data: clean.map((s) => ({ userId: viewer.uid, skill: s.skill.trim(), level: s.level })) });
    }
  });
  return myProfile(viewer);
}
