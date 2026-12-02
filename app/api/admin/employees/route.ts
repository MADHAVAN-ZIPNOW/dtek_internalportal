import { route } from "@/lib/api";
import { createEmployee, employeeInput, listEmployees } from "@/server/services/admin";

export const GET = route({ need: "employees.manage" }, async () => ({ items: await listEmployees() }));
export const POST = route({ need: "employees.manage", body: employeeInput }, async ({ user, body }) => createEmployee(user, body));
