import { z } from "zod";
import { route } from "@/lib/api";
import { setStatus } from "@/server/services/admin";

const schema = z.object({ status: z.enum(["ACTIVE", "ON_NOTICE", "INACTIVE"]) });
export const POST = route<z.infer<typeof schema>, { id: string }>({ need: "employees.manage", body: schema }, async ({ user, params, body }) => setStatus(user, params.id, body.status));
