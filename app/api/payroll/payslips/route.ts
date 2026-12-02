import { route } from "@/lib/api";
import { listPayslips } from "@/server/services/payroll";

export const GET = route({ need: "payroll.self" }, async ({ user, query }) => listPayslips(user, Number(query.get("year")) || undefined));
