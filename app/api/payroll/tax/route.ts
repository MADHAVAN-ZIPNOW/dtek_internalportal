import { route } from "@/lib/api";
import { taxSummaries } from "@/server/services/payroll";

export const GET = route({ need: "payroll.self" }, async ({ user }) => ({ items: await taxSummaries(user) }));
