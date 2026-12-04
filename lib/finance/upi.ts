/** UPI payment link and its QR code (an inline SVG string, so it prints crisply in the PDF). Works in the browser and on the server. */
import QRCode from "qrcode";
import { readableAccent } from "./invoice-html";

export function upiLink(opts: { upiId: string; payee: string; amount: string; note: string; currency?: string }): string {
  if (!opts.upiId || !/^[\w.\-]{2,}@[A-Za-z]{2,}$/.test(opts.upiId) || (opts.currency && opts.currency !== "INR")) return "";
  const q = new URLSearchParams({ pa: opts.upiId, pn: opts.payee.slice(0, 40), am: opts.amount, cu: "INR", tn: opts.note.slice(0, 40) });
  return `upi://pay?${q.toString().replace(/\+/g, "%20")}`;
}

/** SVG markup of a QR code in the (readable) accent colour. */
export async function qrSvg(text: string, accent = "#202124"): Promise<string> {
  if (!text) return "";
  const svg = await QRCode.toString(text, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: readableAccent(accent, "#202124"), light: "#00000000" } });
  return svg.replace(/<svg /, '<svg role="img" aria-label="QR code" ');
}
