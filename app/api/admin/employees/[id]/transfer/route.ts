import type { z } from "zod";
import { route } from "@/lib/api";
import { transferEmployee, transferInput } from "@/server/services/admin";

export const POST = route<z.infer<typeof transferInput>, { id: string }>({ need: "employees.manage", body: transferInput }, async ({ user, params, body }) => transferEmployee(user, params.id, body));
