import { route } from "@/lib/api";
import { companySchema, loadCompany, saveCompany } from "@/server/services/finance/company";

export const GET = route({ need: "finance.view" }, async () => ({ item: await loadCompany() }));
export const PUT = route({ need: "finance.manage", body: companySchema }, async ({ user, body }) => ({ item: await saveCompany(user, body) }));
