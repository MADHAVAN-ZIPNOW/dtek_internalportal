import { route } from "@/lib/api";
import { listBenefits } from "@/server/services/payroll";

export const GET = route({ need: "payroll.self" }, async () => ({ items: await listBenefits() }));
