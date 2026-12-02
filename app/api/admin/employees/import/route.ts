import { route } from "@/lib/api";
import { importEmployees, importInput } from "@/server/services/admin";

export const POST = route({ need: "employees.manage", body: importInput }, async ({ user, body }) => importEmployees(user, body.rows, body.dryRun));
