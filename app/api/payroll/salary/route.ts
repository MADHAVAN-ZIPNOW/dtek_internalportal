import { route } from "@/lib/api";
import { salaryStructure } from "@/server/services/payroll";

export const GET = route({ need: "payroll.self" }, async ({ user }) => salaryStructure(user));
