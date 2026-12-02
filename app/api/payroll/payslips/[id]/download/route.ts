import { route } from "@/lib/api";
import { getPayslip, payslipHtml } from "@/server/services/payroll";

export const GET = route<unknown, { id: string }>({ need: "payroll.self" }, async ({ user, params }) => {
  const p = await getPayslip(user, params.id);
  return new Response(payslipHtml(p), { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": `attachment; filename="payslip-${p.year}-${String(p.month).padStart(2, "0")}.html"`, "Cache-Control": "private, no-store" } });
});
