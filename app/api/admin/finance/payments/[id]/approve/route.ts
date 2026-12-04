import { route } from "@/lib/api";
import { approvePayment } from "@/server/services/finance/payments";

export const POST = route({ need: "finance.approve" }, async ({ user, params }) => approvePayment(user, (params as { id: string }).id));
