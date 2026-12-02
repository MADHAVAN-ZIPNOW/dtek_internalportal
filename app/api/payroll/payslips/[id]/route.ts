import { route } from "@/lib/api";
import { getPayslip } from "@/server/services/payroll";

/** Own payslips only: the lookup is scoped to the signed-in user, so another employee's id answers 404. */
export const GET = route<unknown, { id: string }>({ need: "payroll.self" }, async ({ user, params }) => getPayslip(user, params.id));
