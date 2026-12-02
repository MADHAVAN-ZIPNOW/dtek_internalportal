import { z } from "zod";
import { route } from "@/lib/api";
import { changeRole, ROLE_KEYS } from "@/server/services/admin";

const schema = z.object({ role: z.enum(ROLE_KEYS), action: z.enum(["add", "remove"]) });
/** HR admins may use this for Manager; the service refuses Super Admin / HR / IT roles unless the caller is a Super Admin. */
export const POST = route<z.infer<typeof schema>, { id: string }>({ need: "employees.manage", body: schema }, async ({ user, params, body }) => changeRole(user, params.id, body.role, body.action === "add"));
