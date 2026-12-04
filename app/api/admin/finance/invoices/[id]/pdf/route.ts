import { route } from "@/lib/api";
import { db } from "@/lib/db";
import { finAudit } from "@/server/services/finance/core";
import { invoicePdf } from "@/server/services/finance/invoices";

export const maxDuration = 60;
export const GET = route({ need: "finance.view" }, async ({ user, params, query }) => {
  const id = (params as { id: string }).id;
  const pdf = await invoicePdf(id);
  await finAudit(db, user, "invoice.pdf", "Invoice", id, `PDF of ${pdf.number ?? "draft"} downloaded`);
  return new Response(new Uint8Array(pdf.buffer), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${query.get("inline") ? "inline" : "attachment"}; filename="${pdf.filename}"`, "Cache-Control": "no-store" } });
});
