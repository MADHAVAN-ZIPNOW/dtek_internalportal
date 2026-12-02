import { route } from "@/lib/api";
import { employeeUpdate, getEmployee, updateEmployee } from "@/server/services/admin";

type P = { id: string };
export const GET = route<unknown, P>({ need: "employees.manage" }, async ({ params }) => getEmployee(params.id));
export const PATCH = route<z_Update, P>({ need: "employees.manage", body: employeeUpdate }, async ({ user, params, body }) => updateEmployee(user, params.id, body));
type z_Update = import("zod").infer<typeof employeeUpdate>;
