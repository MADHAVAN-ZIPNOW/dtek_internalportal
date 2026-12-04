import { NextResponse } from "next/server";
import { publicInvoice } from "@/server/services/finance/invoices";

/** The page a customer opens from the invoice e-mail. No sign-in: the long random token is the key. Opening it marks a sent invoice as viewed. */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const html = await publicInvoice(token).catch(() => null);
  if (!html) return new NextResponse("This invoice link is not valid.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'" } });
}
