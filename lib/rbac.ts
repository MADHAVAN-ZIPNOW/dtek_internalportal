/** Role-based access control: one place that says who may do what. Used by the proxy (routes), the API layer and the UI (menus). */
export type RoleKey = "EMPLOYEE" | "MANAGER" | "HR_ADMIN" | "IT_ADMIN" | "FINANCE_ADMIN" | "SUPER_ADMIN";

export const ROLE_LABEL: Record<RoleKey, string> = {
  EMPLOYEE: "Employee", MANAGER: "Manager", HR_ADMIN: "HR Admin", IT_ADMIN: "IT Admin", FINANCE_ADMIN: "Finance Admin", SUPER_ADMIN: "Super Admin",
};

export const PERMISSIONS = {
  "portal.use": "Use the employee portal",
  "directory.view": "View the people directory",
  "leave.apply": "Apply for leave",
  "requests.raise": "Raise HR and IT requests",
  "docs.view": "View documents and policies",
  "payroll.self": "View own payslips and benefits",
  "attendance.self": "Check in and manage own attendance",
  "team.view": "View own team, attendance and approvals",
  "approvals.decide": "Approve or reject team requests",
  "hr.manage": "Manage HR requests, leave policy and people",
  "content.manage": "Publish announcements, policies, documents, events, holidays",
  "employees.manage": "Create, edit, deactivate and import employees",
  "it.manage": "Manage IT tickets, assets, knowledge base and service catalog",
  "reports.view": "View reports and analytics",
  "audit.view": "View the audit log",
  "roles.manage": "Manage roles and permissions",
  "settings.manage": "Manage system settings, branding, integrations and feature flags",
  "finance.view": "View the Finance module (dashboard, invoices, bills, reports)",
  "finance.manage": "Create and edit invoices, bills, expenses, budgets and bank entries",
  "finance.approve": "Approve payments, bills and expense claims; close periods",
} as const;
export type Permission = keyof typeof PERMISSIONS;

const base: Permission[] = ["portal.use", "directory.view", "leave.apply", "requests.raise", "docs.view", "payroll.self", "attendance.self"];
export const ROLE_PERMISSIONS: Record<RoleKey, Permission[]> = {
  EMPLOYEE: base,
  MANAGER: [...base, "team.view", "approvals.decide"],
  HR_ADMIN: [...base, "team.view", "approvals.decide", "hr.manage", "content.manage", "employees.manage", "reports.view", "audit.view"],
  IT_ADMIN: [...base, "team.view", "it.manage", "reports.view"],
  FINANCE_ADMIN: [...base, "finance.view", "finance.manage", "finance.approve"],
  SUPER_ADMIN: Object.keys(PERMISSIONS) as Permission[],
};

export function permissionsOf(roles: RoleKey[]): Set<Permission> {
  return new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r] ?? []));
}
export const can = (roles: RoleKey[], p: Permission) => permissionsOf(roles).has(p);
export const canAny = (roles: RoleKey[], ps: Permission[]) => ps.some((p) => can(roles, p));

/** Which permission a URL needs (first matching prefix wins). Enforced by proxy.ts for pages and by route() for APIs. */
export const ROUTE_RULES: { prefix: string; need: Permission }[] = [
  { prefix: "/admin/roles", need: "roles.manage" },
  { prefix: "/admin/settings", need: "settings.manage" },
  { prefix: "/admin/audit", need: "audit.view" },
  { prefix: "/admin/employees", need: "employees.manage" },
  { prefix: "/admin/org", need: "employees.manage" },
  { prefix: "/admin/content", need: "content.manage" },
  { prefix: "/admin/leave", need: "hr.manage" },
  { prefix: "/admin/hr", need: "hr.manage" },
  { prefix: "/admin/devices", need: "hr.manage" },
  { prefix: "/admin/attendance", need: "hr.manage" },
  { prefix: "/admin/it", need: "it.manage" },
  { prefix: "/admin/finance", need: "finance.view" },
  { prefix: "/api/admin/finance", need: "finance.view" },
  { prefix: "/admin/reports", need: "reports.view" },
  { prefix: "/admin", need: "reports.view" },
  { prefix: "/team", need: "team.view" },
  { prefix: "/approvals", need: "approvals.decide" },
];
export function permissionForPath(path: string): Permission | null {
  return ROUTE_RULES.find((r) => path === r.prefix || path.startsWith(r.prefix + "/"))?.need ?? null;
}

/** Where each role lands after sign-in. */
export const homeFor = (roles: RoleKey[]) => (can(roles, "roles.manage") || can(roles, "hr.manage") || can(roles, "it.manage") ? "/dashboard" : "/dashboard");
