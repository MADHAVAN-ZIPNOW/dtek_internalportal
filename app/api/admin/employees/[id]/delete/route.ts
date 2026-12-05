import { z } from "zod";
import { route } from "@/lib/api";
import { deleteEmployee } from "@/server/services/admin";

const schema = z.object({ confirm: z.string().min(1, "Type the employee's e-mail to confirm.") });
/** Permanent delete. The service enforces Super Admin only; "employees.manage" here just keeps ordinary staff out earlier. */
export const POST = route<z.infer<typeof schema>, { id: string }>({ need: "employees.manage", body: schema }, async ({ user, params, body }) => deleteEmployee(user, params.id, body.confirm));
