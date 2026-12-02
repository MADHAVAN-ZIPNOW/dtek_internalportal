import { route } from "@/lib/api";
import { createReimbursement, listReimbursements, reimbursementCategories, reimbursementInput } from "@/server/services/payroll";

export const GET = route({ need: "payroll.self" }, async ({ user }) => ({ items: await listReimbursements(user), categories: reimbursementCategories }));
export const POST = route({ need: "payroll.self", body: reimbursementInput }, async ({ user, body }) => createReimbursement(user, body));
