import { LayoutDashboard, Users, CalendarDays, Clock, LifeBuoy, FileText, Megaphone, CalendarCheck, Wallet, GraduationCap, UserCheck, ClipboardCheck, ShieldCheck, Settings, BarChart3, ScrollText, KeyRound, Building2, Laptop, Briefcase, BookOpen, UserCog, Network, Inbox, FileBarChart, Fingerprint, Landmark, type LucideIcon } from "lucide-react";
import type { Permission } from "./rbac";

export type NavItem = { href: string; label: string; icon: LucideIcon; need?: Permission };
export type NavSection = { title: string; items: NavItem[] };

/** The sidebar. An item only shows when the signed-in role has the permission (the pages and APIs enforce the same rule again). */
export const NAV: NavSection[] = [
  {
    title: "Workspace",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/directory", label: "People", icon: Users, need: "directory.view" },
      { href: "/org-chart", label: "Org chart", icon: Network, need: "directory.view" },
      { href: "/announcements", label: "Announcements", icon: Megaphone },
      { href: "/events", label: "Events", icon: CalendarCheck },
    ],
  },
  {
    title: "My work",
    items: [
      { href: "/leave", label: "Leave", icon: CalendarDays, need: "leave.apply" },
      { href: "/attendance", label: "Attendance", icon: Clock, need: "attendance.self" },
      { href: "/hr-requests", label: "HR requests", icon: Inbox, need: "requests.raise" },
      { href: "/it-helpdesk", label: "IT helpdesk", icon: LifeBuoy, need: "requests.raise" },
      { href: "/documents", label: "Documents & policies", icon: FileText, need: "docs.view" },
      { href: "/payroll", label: "Payroll & benefits", icon: Wallet, need: "payroll.self" },
      { href: "/learning", label: "Learning & career", icon: GraduationCap },
    ],
  },
  {
    title: "Manager",
    items: [
      { href: "/approvals", label: "Approvals", icon: ClipboardCheck, need: "approvals.decide" },
      { href: "/team", label: "My team", icon: UserCheck, need: "team.view" },
    ],
  },
  {
    title: "Administration",
    items: [
      { href: "/admin", label: "Overview & reports", icon: BarChart3, need: "reports.view" },
      { href: "/admin/employees", label: "Employees", icon: UserCog, need: "employees.manage" },
      { href: "/admin/org", label: "Departments & locations", icon: Building2, need: "employees.manage" },
      { href: "/admin/content", label: "Content management", icon: Megaphone, need: "content.manage" },
      { href: "/admin/leave", label: "Leave policy & workflows", icon: CalendarDays, need: "hr.manage" },
      { href: "/admin/hr", label: "HR request queue", icon: Briefcase, need: "hr.manage" },
      { href: "/admin/attendance", label: "Company attendance", icon: Clock, need: "hr.manage" },
      { href: "/admin/devices", label: "Attendance devices", icon: Fingerprint, need: "hr.manage" },
      { href: "/admin/it", label: "IT service desk", icon: Laptop, need: "it.manage" },
      { href: "/admin/finance", label: "Finance", icon: Landmark, need: "finance.view" },
      { href: "/admin/roles", label: "Roles & permissions", icon: KeyRound, need: "roles.manage" },
      { href: "/admin/audit", label: "Audit log", icon: ScrollText, need: "audit.view" },
      { href: "/admin/settings", label: "System settings", icon: Settings, need: "settings.manage" },
    ],
  },
];
export const ICONS = { ShieldCheck, BookOpen, FileBarChart };
