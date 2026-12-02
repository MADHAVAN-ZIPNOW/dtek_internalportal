/* First-run setup. Creates ONLY what the portal cannot work without: roles and permissions, leave types, document categories, default settings, and the first Super Admin.
   No people, no leave, no tickets, no documents: everything else is real data that HR and IT add. Safe to run on every start (it only adds what is missing).
   The first admin is created only when the database has no users, from ADMIN_EMAIL and ADMIN_PASSWORD (or ADMIN_NAME). */
import { PrismaClient, type RoleKey } from "@prisma/client";
import bcrypt from "bcryptjs";
import { ROLE_PERMISSIONS, PERMISSIONS, ROLE_LABEL } from "../lib/rbac";

const db = new PrismaClient();

async function main() {
  const perms = await Promise.all(Object.entries(PERMISSIONS).map(([key, label]) => db.permission.upsert({ where: { key }, update: { label }, create: { key, label } })));
  const roleIds: Record<string, string> = {};
  for (const key of Object.keys(ROLE_PERMISSIONS) as RoleKey[]) {
    const r = await db.role.upsert({ where: { key }, update: {}, create: { key, name: ROLE_LABEL[key], description: `${ROLE_LABEL[key]} access` } });
    roleIds[key] = r.id;
    await db.rolePermission.createMany({ data: perms.filter((p) => ROLE_PERMISSIONS[key].includes(p.key as never)).map((p) => ({ roleId: r.id, permissionId: p.id })), skipDuplicates: true });
  }

  for (const [name, code, annualQuota, carryForward, requiresAttachment, color] of [
    ["Casual Leave", "CL", 12, false, false, "#6366f1"], ["Sick Leave", "SL", 10, false, true, "#ef4444"], ["Earned Leave", "EL", 15, true, false, "#10b981"],
    ["Comp-off", "CO", 4, false, false, "#f59e0b"], ["Maternity / Paternity", "MP", 90, false, true, "#ec4899"], ["Work From Home", "WFH", 0, false, false, "#0ea5e9"],
  ] as const) await db.leaveType.upsert({ where: { code }, update: {}, create: { name, code, annualQuota, carryForward, requiresAttachment, color } });

  for (const name of ["HR", "Finance", "Security", "Engineering", "Onboarding", "Benefits"]) await db.documentCategory.upsert({ where: { slug: name.toLowerCase() }, update: {}, create: { name, slug: name.toLowerCase() } });

  for (const [key, value] of [["brand.name", process.env.COMPANY_NAME || "Nexora Technologies"], ["brand.accent", "#4f46e5"], ["feature.learning", "on"], ["feature.careers", "on"], ["feature.events", "on"], ["feature.attendance", "on"], ["session.idle_minutes", "30"]])
    await db.systemSetting.upsert({ where: { key }, update: {}, create: { key, value } });

  if ((await db.user.count()) === 0) {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !password || password.length < 10) {
      console.warn("No users yet. Set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters) to create the first Super Admin.");
    } else {
      const [dept, desig, loc] = await Promise.all([
        db.department.upsert({ where: { name: "Administration" }, update: {}, create: { name: "Administration", code: "ADM" } }),
        db.designation.upsert({ where: { title: "Administrator" }, update: {}, create: { title: "Administrator", level: 7 } }),
        db.location.upsert({ where: { name: "Head Office" }, update: {}, create: { name: "Head Office", city: "Head Office" } }),
      ]);
      await db.user.create({
        data: {
          email, name: process.env.ADMIN_NAME?.trim() || email.split("@")[0]!.replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), passwordHash: await bcrypt.hash(password, 10), onboarded: true,
          roles: { create: [{ roleId: roleIds["SUPER_ADMIN"]! }, { roleId: roleIds["EMPLOYEE"]! }] },
          profile: { create: { employeeCode: "NX0001", joinedOn: new Date(), departmentId: dept.id, designationId: desig.id, locationId: loc.id } },
        },
      });
      const year = new Date().getFullYear();
      const u = await db.user.findUnique({ where: { email } });
      for (const t of await db.leaveType.findMany({ where: { code: { notIn: ["MP", "WFH"] } } })) await db.leaveBalance.create({ data: { userId: u!.id, leaveTypeId: t.id, year, total: t.annualQuota } });
      console.log(`Created the first Super Admin: ${email}`);
    }
  }
  console.log("Bootstrap done.");
}
main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
