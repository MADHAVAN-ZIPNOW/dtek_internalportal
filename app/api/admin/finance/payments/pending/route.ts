import { route } from "@/lib/api";
import { pendingPayments } from "@/server/services/finance/payments";

export const GET = route({ need: "finance.view" }, async ({ user }) => ({ items: await pendingPayments(user.uid) }));
