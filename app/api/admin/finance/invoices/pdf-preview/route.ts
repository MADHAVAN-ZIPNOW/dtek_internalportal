import { route } from "@/lib/api";
import { previewPdf } from "@/server/services/finance/invoices";

export const maxDuration = 60;
/** PDF of the form as it is on screen (nothing is saved). The body is the invoice document. */
export const POST = route({ need: "finance.manage" }, async ({ req }) => {
  const doc = await req.json().catch(() => ({}));
  const buffer = await previewPdf(doc);
  return new Response(new Uint8Array(buffer), { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="invoice-draft.pdf"', "Cache-Control": "no-store" } });
});
