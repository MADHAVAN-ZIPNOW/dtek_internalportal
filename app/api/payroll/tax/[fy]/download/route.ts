import { route } from "@/lib/api";
import { db } from "@/lib/db";
import { assertFy, taxHtml, taxSummary } from "@/server/services/payroll";

export const GET = route<unknown, { fy: string }>({ need: "payroll.self" }, async ({ user, params }) => {
  const s = await taxSummary(user, assertFy(params.fy));
  const prof = await db.employeeProfile.findUnique({ where: { userId: user.uid }, select: { employeeCode: true } });
  return new Response(taxHtml(s, user.name, prof?.employeeCode ?? ""), { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": `attachment; filename="tax-summary-FY${s.label}.html"`, "Cache-Control": "private, no-store" } });
});
