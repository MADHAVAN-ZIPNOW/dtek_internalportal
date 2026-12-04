/**
 * The invoice as one self-contained HTML document. The SAME function feeds the live preview (iframe), the public "view invoice" page and the PDF
 * (headless Chrome), so what you see is what is sent. Pure: no database, no network. All text is escaped; images must be data URIs or same-origin paths.
 *
 * Design language ("Google-style"): white page, generous space, hairline light-grey dividers, no filled header bands. Inter / Roboto with a clear
 * hierarchy: a large light title, small grey labels, medium-weight right-aligned amounts. ONE accent colour (the company's), used only for the title,
 * the total, the Pay button and the QR code.
 */
import { amountInWords } from "./words";
import { formatMoney, D, r2 } from "./money";
import { stateName, placeLabel } from "./india";
import type { InvoiceTotals } from "./gst";
import type { InvoiceDoc, Party, Template } from "./invoice-schema";

export type RenderInput = {
  doc: InvoiceDoc;
  totals: InvoiceTotals;
  /** Null for a draft that has no number yet. */
  number: string | null;
  /** Amount already received, in the invoice currency. */
  amountPaid?: string;
  status?: string;
  /** Inline SVG markup of the UPI QR (already generated), if the seller has a UPI id. */
  upiQrSvg?: string;
  /** `upi://pay?...` link for the Pay button. */
  upiLink?: string;
  irnQrSvg?: string;
  /** Images as data URIs (PDF) or same-origin paths (preview). */
  logoSrc?: string;
  signatureSrc?: string;
  /** "light" (default, and always for PDF) or "dark" (in-app preview only). */
  theme?: "light" | "dark";
  /** Add Google Fonts (preview / public page only: the PDF engine has no network and uses installed Inter / Roboto). */
  webFonts?: boolean;
  /** Show the "computer-generated" line inside the page (preview). The PDF prints it in the page footer instead. */
  inlineFooter?: boolean;
};

export const GENERATED_NOTE = "This is a computer-generated invoice";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const multiline = (s: string) => esc(s).replace(/\r?\n/g, "<br>");
const safeSrc = (s?: string) => (s && (/^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(s) || /^\/api\/files\/[\w-]+\/[^"'<>\s]*$/.test(s)) ? s : "");
const safeUpi = (s?: string) => (s && /^upi:\/\/pay\?[\w%&=.@+\-:~!*'()]*$/.test(s) ? s : "");

/** Relative luminance contrast of a hex colour against white. */
function contrastOnWhite(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  return 1.05 / (L + 0.05);
}
/** The accent as picked; if it is too pale to read as text on white, darkened until it can be. */
export function readableAccent(hex: string, fallback = "#4f46e5") {
  let h = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : fallback;
  for (let i = 0; i < 12 && contrastOnWhite(h) < 4.5; i++) {
    const rgb = [1, 3, 5].map((k) => Math.max(0, Math.round(parseInt(h.slice(k, k + 2), 16) * 0.88)));
    h = "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");
  }
  return h;
}

const fmtDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
const num = (v: string) => { const d = D(v); return d.isInteger() ? d.toString() : d.toDecimalPlaces(3).toString(); };

const partyBlock = (label: string, p: Party | null, extra = "") => {
  if (!p || !(p.name || p.addressLine1 || p.city)) return `<div class="col"><div class="label">${label}</div><div class="muted">–</div></div>`;
  const cityLine = [p.city, p.pincode].filter(Boolean).join(" ");
  const state = p.stateCode ? placeLabel(p.stateCode) : "";
  return `<div class="col"><div class="label">${label}</div>
    <div class="name">${esc(p.name)}</div>
    <div class="addr">${[[p.addressLine1, p.addressLine2].filter(Boolean).join(", "), [cityLine, state].filter(Boolean).join(", ")].filter(Boolean).map(esc).join("<br>")}</div>
    <div class="ids">${p.gstin ? `<span><i>GSTIN</i> ${esc(p.gstin)}</span>` : ""}${p.pan ? `<span><i>PAN</i> ${esc(p.pan)}</span>` : ""}</div>
    <div class="addr">${[p.contactName, p.email, p.phone].filter(Boolean).map(esc).join(" · ")}</div>${extra}</div>`;
};

export function renderInvoiceHtml(inp: RenderInput): string {
  const { doc, totals: t } = inp;
  const tpl: Template = doc.template;
  const cur = doc.currency || "INR";
  const accent = readableAccent(doc.accentColor || "#4f46e5");
  const dark = inp.theme === "dark";
  const intra = t.supplyType === "INTRA";
  const m = (v: string | number) => formatMoney(v, cur);
  const plainNum = (v: string) => formatMoney(v, cur).replace(/^[^\d-]*/, (s) => (s.includes("-") ? "-" : ""));
  const s = doc.seller;
  const paid = D(inp.amountPaid ?? 0);
  const total = D(t.total);
  const due = total.minus(paid);
  const sellerAddr = [[s.addressLine1, s.addressLine2].filter(Boolean).join(", "), [[s.city, s.pincode].filter(Boolean).join(" "), s.stateCode ? placeLabel(s.stateCode) : ""].filter(Boolean).join(", ")].filter(Boolean);
  const logo = safeSrc(inp.logoSrc);
  const sign = safeSrc(inp.signatureSrc);
  const upi = safeUpi(inp.upiLink);
  const number = inp.number ?? "";
  const supplyLabel = t.supplyType === "INTRA" ? "Intra-state supply (CGST + SGST)" : t.supplyType === "EXPORT" ? "Export (IGST)" : "Inter-state supply (IGST)";
  const status = (inp.status ?? "").toUpperCase();

  /* ---------- line items ---------- */
  const showDisc = t.lines.some((l) => !D(l.discount).isZero());
  const rows = t.lines.map((l) => `<tr>
      <td class="n">${l.position}</td>
      <td class="desc"><div>${multiline(l.description)}</div>${l.hsn ? `<div class="sub">HSN/SAC ${esc(l.hsn)}</div>` : ""}</td>
      <td class="r">${esc(num(l.quantity))}<div class="sub">${esc(l.unit)}</div></td>
      <td class="r">${plainNum(l.rate)}</td>
      ${showDisc ? `<td class="r">${D(l.discount).isZero() ? "–" : plainNum(l.discount)}</td>` : ""}
      <td class="r">${plainNum(l.taxable)}</td>
      <td class="r">${l.taxType === "TAXABLE" ? `${esc(num(l.gstRate))}%` : `<span class="sub">${l.taxType === "EXEMPT" ? "Exempt" : l.taxType === "NIL_RATED" ? "Nil rated" : "Zero rated"}</span>`}</td>
      <td class="r strong">${plainNum(l.amount)}</td></tr>`).join("");

  /* ---------- HSN-wise tax summary ---------- */
  const taxRows = t.hsnSummary.map((h) => {
    const half = D(h.gstRate).div(2);
    return `<tr><td>${esc(h.hsn || "–")}</td><td class="r">${plainNum(h.taxable)}</td>
      ${intra ? `<td class="r">${esc(half.toString())}%</td><td class="r">${plainNum(h.cgst)}</td><td class="r">${esc(half.toString())}%</td><td class="r">${plainNum(h.sgst)}</td>`
              : `<td class="r">${esc(num(h.gstRate))}%</td><td class="r">${plainNum(h.igst)}</td>`}
      <td class="r">${plainNum(h.tax)}</td></tr>`;
  }).join("");
  const taxHead = intra
    ? `<tr><th>HSN/SAC</th><th class="r">Taxable value</th><th class="r" colspan="2">CGST</th><th class="r" colspan="2">SGST</th><th class="r">Total tax</th></tr>`
    : `<tr><th>HSN/SAC</th><th class="r">Taxable value</th><th class="r" colspan="2">IGST</th><th class="r">Total tax</th></tr>`;

  /* ---------- totals ---------- */
  const line = (k: string, v: string, cls = "") => `<div class="trow ${cls}"><span>${k}</span><span>${v}</span></div>`;
  const totalsRows = [
    line("Subtotal", m(t.subtotal)),
    !D(t.discountTotal).isZero() ? line("Discount", `-${m(t.discountTotal)}`) : "",
    line("Taxable value", m(t.taxableValue)),
    intra ? line("CGST", m(t.cgst)) + line("SGST", m(t.sgst)) : line("IGST", m(t.igst)),
    !D(t.roundOff).isZero() ? line("Round off", m(t.roundOff)) : "",
    `<div class="rule"></div>`,
    line("Total", `<b class="accent">${m(t.total)}</b>`, "grand"),
    cur !== "INR" ? line(`In INR (@ ${esc(doc.exchangeRate)})`, formatMoney(r2(D(t.total).times(D(doc.exchangeRate).isZero() ? 1 : D(doc.exchangeRate))), "INR")) : "",
    !paid.isZero() ? line("Amount received", `-${m(paid.toFixed(2))}`) : "",
    !paid.isZero() ? line("Balance due", `<b>${m(due.toFixed(2))}</b>`, "due") : "",
  ].join("");

  const dueLabel = status === "PAID" || due.lte(0) ? "Paid in full" : status === "CANCELLED" ? "Cancelled" : "Total due";
  const dueAmount = status === "CANCELLED" ? "–" : m(due.lte(0) ? total.toFixed(2) : due.toFixed(2));
  const payBtn = upi && due.gt(0) && status !== "CANCELLED" ? `<a class="pay" href="${esc(upi)}">Pay ${m(due.toFixed(2))}</a>` : "";

  const bank = [
    s.bankName && ["Bank", s.bankName], s.bankAccountName && ["Account name", s.bankAccountName], s.bankAccountNo && ["Account no.", s.bankAccountNo],
    s.bankIfsc && ["IFSC", s.bankIfsc], s.bankBranch && ["Branch", s.bankBranch], s.upiId && ["UPI", s.upiId],
  ].filter(Boolean) as [string, string][];

  const fonts = inp.webFonts ? `<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet">` : "";

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(number ? `Invoice ${number}` : "Invoice draft")}</title>${fonts}
<style>
:root{--ink:${dark ? "#e8eaed" : "#202124"};--muted:${dark ? "#9aa0a6" : "#5f6368"};--faint:${dark ? "#80868b" : "#80868b"};--line:${dark ? "#3c4043" : "#e8eaed"};--line2:${dark ? "#2f3235" : "#f1f3f4"};--bg:${dark ? "#202124" : "#ffffff"};--accent:${dark ? lighten(accent) : accent}}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:${dark ? "#171717" : "#fff"}}
body{font-family:"Google Sans",Inter,Roboto,"Segoe UI","Helvetica Neue",Arial,sans-serif;color:var(--ink);font-size:11px;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-feature-settings:"tnum" 1,"cv11" 1}
.page{width:210mm;max-width:100%;min-height:100%;margin:0 auto;padding:6mm 14mm 4mm;background:var(--bg)}
.accent{color:var(--accent)}
.muted{color:var(--muted)}
.label{font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--faint);margin-bottom:5px;font-weight:500}
.sub{font-size:9.5px;color:var(--faint);margin-top:1px}
.r{text-align:right;font-variant-numeric:tabular-nums}
.strong{font-weight:500}
/* header */
.head{display:flex;justify-content:space-between;align-items:flex-start;gap:24px}
.brand{display:flex;gap:14px;align-items:flex-start;min-width:0}
.brand img{max-height:46px;max-width:150px;object-fit:contain;display:block}
.brand .co{font-size:15px;font-weight:500;letter-spacing:-.01em}
.brand .a{color:var(--muted);font-size:10.5px;margin-top:2px}
.brand .ids{color:var(--muted);font-size:10.5px;margin-top:4px;display:flex;gap:12px;flex-wrap:wrap}
.title{text-align:right;flex-shrink:0}
.title h1{margin:0;font-size:28px;font-weight:300;letter-spacing:-.02em;color:var(--accent);line-height:1.1}
.title .meta{margin-top:8px;display:grid;grid-template-columns:auto auto;gap:3px 14px;justify-content:end;font-size:10.5px}
.title .meta span:nth-child(odd){color:var(--faint)}
.title .meta span:nth-child(even){font-weight:500}
.draft{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:1px 9px;font-size:9.5px;color:var(--muted);margin-top:8px}
.status{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:1px 9px;font-size:9.5px;color:var(--muted);margin-top:8px;margin-left:6px;text-transform:capitalize}
/* amount due */
.due-top{margin:14px 0 0;padding:10px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:16px}
.due-top .amt{font-size:24px;font-weight:400;letter-spacing:-.02em;line-height:1.15;font-variant-numeric:tabular-nums}
.due-top .when{color:var(--muted);font-size:10.5px;margin-top:2px}
a.pay{display:inline-block;text-decoration:none;color:var(--accent);border:1px solid var(--accent);border-radius:999px;padding:7px 18px;font-weight:500;font-size:11px}
/* parties */
.cols{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:14px}
.name{font-weight:500;font-size:12.5px}
.addr{color:var(--muted);margin-top:2px}
.ids{display:flex;gap:12px;flex-wrap:wrap;margin-top:3px;color:var(--muted);font-size:10.5px}
.ids i{font-style:normal;color:var(--faint);margin-right:3px}
.facts{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:12px;padding-top:10px;border-top:1px solid var(--line2)}
.facts div b{display:block;font-weight:500;margin-top:1px}
/* table */
table{border-collapse:collapse;width:100%}
.items{margin-top:14px}
.items thead{display:table-header-group}
.items th{font-size:9.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--faint);font-weight:500;text-align:left;padding:7px 6px;border-bottom:1px solid var(--line)}
.items th.r{text-align:right}
.items td{padding:7px 6px;border-bottom:1px solid var(--line2);vertical-align:top}
.items td.n{color:var(--faint);width:22px}
.items td.desc{width:36%}
.items tr{break-inside:avoid;page-break-inside:avoid}
/* totals + tax */
.lower{display:grid;grid-template-columns:1.25fr 1fr;gap:32px;margin-top:14px;break-inside:avoid;page-break-inside:avoid}
.tax th{font-size:9px;letter-spacing:.05em;text-transform:uppercase;color:var(--faint);font-weight:500;text-align:left;padding:5px 5px;border-bottom:1px solid var(--line)}
.tax th.r{text-align:right}
.tax td{padding:5px 5px;border-bottom:1px solid var(--line2);font-size:10.5px}
.tax-wrap .label{margin-bottom:6px}
.trow{display:flex;justify-content:space-between;gap:16px;padding:3px 0;color:var(--muted)}
.trow span:last-child{color:var(--ink);font-variant-numeric:tabular-nums}
.rule{height:1px;background:var(--line);margin:6px 0}
.trow.grand{font-size:15px;padding:6px 0}
.trow.grand span:first-child{color:var(--ink);font-weight:500}
.trow.grand b{font-weight:500}
.trow.due span:last-child{font-weight:500}
/* footer */
.foot{margin-top:14px;border-top:1px solid var(--line);padding-top:10px;break-inside:avoid;page-break-inside:avoid}
.words{font-size:11.5px}
.words b{font-weight:500}
.foot-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:28px;margin-top:12px}
.bank{display:grid;grid-template-columns:auto 1fr;gap:3px 14px;font-size:10.5px}
.bank span:nth-child(odd){color:var(--faint)}
.bankqr{display:flex;gap:16px;align-items:flex-start}
.qr{flex-shrink:0;text-align:center}
.qr svg{width:78px;height:78px;display:block}
.qr .cap{font-size:8.5px;color:var(--muted);max-width:78px;margin-top:3px;line-height:1.3}
.terms{font-size:10px;color:var(--muted);white-space:normal}
.sig{margin-top:10px;text-align:right}
.sig img{max-height:54px;max-width:170px;object-fit:contain;display:inline-block}
.sig .who{font-size:10px;color:var(--muted);border-top:1px solid var(--line);display:inline-block;padding-top:4px;min-width:170px;text-align:center;margin-top:4px}
.due-bottom{margin-top:12px;padding-top:8px;border-top:1px solid var(--line);display:flex;justify-content:space-between;align-items:baseline}
.due-bottom .amt{font-size:18px;font-variant-numeric:tabular-nums}
.generated{margin-top:14px;text-align:center;font-size:9px;color:var(--faint)}
.irn{font-size:9px;color:var(--faint);word-break:break-all;margin-top:6px;max-width:230px}
.irnqr svg{width:64px;height:64px;display:block;margin-top:6px}
/* template: CLASSIC (more structure: a light frame and a tinted table header) */
.t-classic .items{border:1px solid var(--line);border-radius:6px;overflow:hidden}
.t-classic .items th{background:${dark ? "#26282b" : "#f8f9fa"}}
.t-classic .due-top{border:1px solid var(--line);border-radius:8px;padding:14px 16px}
.t-classic .facts{border:1px solid var(--line);border-radius:6px;padding:12px 14px}
.t-classic .head{border-bottom:1px solid var(--line);padding-bottom:14px}
.t-classic .title h1{font-weight:400}
/* template: COMPACT (denser, for long invoices) */
.t-compact{font-size:10.5px}
.t-compact .page{padding-top:8mm}
.t-compact .title h1{font-size:24px}
.t-compact .due-top{margin-top:12px;padding:9px 0}
.t-compact .due-top .amt{font-size:20px}
.t-compact .cols{margin-top:12px}
.t-compact .items{margin-top:12px}
.t-compact .items td{padding:5px 6px}
.t-compact .lower,.t-compact .foot{margin-top:14px}
@page{size:A4;margin:0}
@media print{.page{width:auto;padding:0 14mm;min-height:0}.generated.inline{display:none}}
@media (max-width:640px){.page{padding:16px}.head{flex-direction:column}.title{text-align:left}.title .meta{justify-content:start}.cols,.lower,.foot-grid{grid-template-columns:1fr}.facts{grid-template-columns:1fr 1fr}.items{display:block;overflow-x:auto}}
</style></head>
<body class="t-${tpl.toLowerCase()}"><div class="page">

<div class="head">
  <div class="brand">${logo ? `<img src="${esc(logo)}" alt="">` : ""}
    <div><div class="co">${esc(s.name || "Your company")}</div>
      <div class="a">${sellerAddr.map(esc).join("<br>")}</div>
      <div class="ids">${s.gstin ? `<span>GSTIN ${esc(s.gstin)}</span>` : ""}${s.pan ? `<span>PAN ${esc(s.pan)}</span>` : ""}</div>
      <div class="a">${[s.email, s.phone, s.website].filter(Boolean).map(esc).join(" · ")}</div></div></div>
  <div class="title"><h1>Tax Invoice</h1>
    <div class="meta">
      <span>Invoice no.</span><span>${number ? esc(number) : "Assigned on save"}</span>
      <span>Date</span><span>${esc(fmtDate(doc.invoiceDate))}</span>
      <span>Due date</span><span>${esc(fmtDate(doc.dueDate))}</span>
      ${doc.poReference ? `<span>PO ref.</span><span>${esc(doc.poReference)}</span>` : ""}
    </div>
    ${!number ? `<span class="draft">Draft</span>` : ""}${status && status !== "DRAFT" && status !== "SENT" ? `<span class="status">${esc(status.replace(/_/g, " ").toLowerCase())}</span>` : ""}
    ${doc.irn ? `<div class="irn">IRN ${esc(doc.irn)}</div>` : ""}${inp.irnQrSvg ? `<div class="irnqr">${inp.irnQrSvg}</div>` : ""}
  </div>
</div>

<div class="due-top"><div><div class="label" style="margin:0">${dueLabel}</div><div class="amt">${dueAmount}</div><div class="when">${status === "PAID" || due.lte(0) ? "Thank you" : `Due by ${esc(fmtDate(doc.dueDate))}`}</div></div>${payBtn}</div>

<div class="cols">${partyBlock("Bill to", doc.billTo)}${doc.shipTo && (doc.shipTo.name || doc.shipTo.addressLine1) ? partyBlock("Ship to", doc.shipTo) : `<div class="col"><div class="label">Ship to</div><div class="muted">Same as bill to</div></div>`}</div>
<div class="facts">
  <div><span class="label">Place of supply</span><b>${esc(placeLabel(doc.placeOfSupply) || "–")}</b></div>
  <div><span class="label">Supply type</span><b>${esc(supplyLabel)}</b></div>
  <div><span class="label">Reverse charge</span><b>${doc.reverseCharge ? "Yes" : "No"}</b></div>
  <div><span class="label">Currency</span><b>${esc(cur)}</b></div>
</div>

<table class="items"><thead><tr><th>#</th><th>Description</th><th class="r">Qty</th><th class="r">Rate</th>${showDisc ? `<th class="r">Discount</th>` : ""}<th class="r">Taxable</th><th class="r">GST</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table>

<div class="lower">
  <div class="tax-wrap"><div class="label">Tax summary</div><table class="tax"><thead>${taxHead}</thead><tbody>${taxRows}</tbody></table></div>
  <div class="totals">${totalsRows}</div>
</div>

<div class="foot">
  <div class="words"><span class="label" style="display:block">Amount in words</span><b>${esc(amountInWords(t.total, cur))}</b></div>
  <div class="foot-grid">
    <div>
      <div class="bankqr">
        <div>${bank.length ? `<div class="label">Bank details</div><div class="bank">${bank.map(([k, v]) => `<span>${esc(k)}</span><span>${esc(v)}</span>`).join("")}</div>` : ""}</div>
        ${inp.upiQrSvg && due.gt(0) ? `<div class="qr">${inp.upiQrSvg}<div class="cap">Scan to pay with any UPI app</div></div>` : ""}
      </div>
    </div>
    <div>
      ${doc.terms ? `<div class="label">Terms &amp; conditions</div><div class="terms">${multiline(doc.terms)}</div>` : ""}
      ${doc.notes ? `<div class="label" style="margin-top:10px">Notes</div><div class="terms">${multiline(doc.notes)}</div>` : ""}
    </div>
  </div>
  <div class="sig">${sign ? `<img src="${esc(sign)}" alt="Signature"><br>` : `<div style="height:36px"></div>`}<span class="who">Authorised signatory${doc.signatory ? `: ${esc(doc.signatory)}` : ""}<br>for ${esc(s.name)}</span></div>
  <div class="due-bottom"><span class="label" style="margin:0">${dueLabel}</span><span class="amt accent">${dueAmount}</span></div>
</div>
${inp.inlineFooter ? `<div class="generated inline">${GENERATED_NOTE}</div>` : ""}
</div></body></html>`;
}

/** A lighter tint of the accent for the dark preview so it stays readable on a dark page. */
function lighten(hex: string) {
  const rgb = [1, 3, 5].map((k) => Math.min(255, Math.round(parseInt(hex.slice(k, k + 2), 16) + (255 - parseInt(hex.slice(k, k + 2), 16)) * 0.45)));
  return "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");
}
export { stateName };
