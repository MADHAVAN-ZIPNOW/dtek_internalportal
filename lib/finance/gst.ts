/**
 * The invoice tax engine. Pure, decimal-safe, no database. This is the ONLY place invoice arithmetic happens: the AI never computes an amount.
 *
 * Rules implemented:
 *  - line gross = quantity x rate; discount = percentage OR a flat amount (percentage wins when both are given); taxable = gross - discount.
 *  - supply type: seller state == place of supply -> INTRA (CGST + SGST, each half of the GST rate); otherwise INTER (IGST);
 *    place of supply "96" (other country) is an EXPORT and is taxed like INTER (IGST) unless the line is zero-rated.
 *  - EXEMPT, NIL_RATED and ZERO_RATED lines carry no tax.
 *  - tax is computed per line and rounded to 2 places half-up; the invoice totals are the sums of the lines (what the printed lines add up to).
 *  - grand total is rounded to the nearest rupee and the difference is shown as round-off.
 */
import { D, Decimal, eq, r0, r2, sum, type Num } from "./money";

export type TaxType = "TAXABLE" | "EXEMPT" | "NIL_RATED" | "ZERO_RATED";
export type SupplyType = "INTRA" | "INTER" | "EXPORT";

export type LineInput = {
  description: string;
  hsn?: string;
  quantity: Num;
  unit?: string;
  rate: Num;
  /** Percentage discount (0-100). */
  discountPct?: Num;
  /** Flat discount in currency, used when discountPct is empty or 0. */
  discount?: Num;
  gstRate?: Num;
  taxType?: TaxType;
};

export type LineResult = {
  position: number; description: string; hsn: string; unit: string;
  quantity: string; rate: string; discountPct: string; discount: string; gross: string; taxable: string;
  gstRate: string; taxType: TaxType; cgst: string; sgst: string; igst: string; tax: string; amount: string;
};

export type InvoiceTotals = {
  supplyType: SupplyType;
  lines: LineResult[];
  subtotal: string; discountTotal: string; taxableValue: string;
  cgst: string; sgst: string; igst: string; taxTotal: string;
  roundOff: string; total: string;
  /** HSN-wise tax summary (grouped by HSN + rate + tax type). */
  hsnSummary: { hsn: string; gstRate: string; taxType: TaxType; taxable: string; cgst: string; sgst: string; igst: string; tax: string }[];
};

export const GST_RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 14, 18, 28, 40] as const;

export function supplyTypeOf(sellerState: string, placeOfSupply: string): SupplyType {
  if (placeOfSupply === "96") return "EXPORT";
  if (!sellerState || !placeOfSupply) return "INTRA";
  return sellerState === placeOfSupply ? "INTRA" : "INTER";
}

export function computeLine(l: LineInput, position: number, supply: SupplyType): LineResult {
  const qty = D(l.quantity);
  const rate = D(l.rate);
  const gross = r2(qty.times(rate));
  const pct = Decimal.min(Decimal.max(D(l.discountPct), 0), 100);
  const discount = pct.gt(0) ? r2(gross.times(pct).div(100)) : Decimal.min(Decimal.max(r2(D(l.discount)), 0), gross);
  const taxable = gross.minus(discount);
  const taxType: TaxType = l.taxType ?? "TAXABLE";
  const gstRate = taxType === "TAXABLE" ? Decimal.max(D(l.gstRate ?? 18), 0) : new Decimal(0);

  let cgst = new Decimal(0), sgst = new Decimal(0), igst = new Decimal(0);
  if (taxType === "TAXABLE" && gstRate.gt(0)) {
    if (supply === "INTRA") { const half = r2(taxable.times(gstRate).div(200)); cgst = half; sgst = half; }
    else igst = r2(taxable.times(gstRate).div(100));
  }
  const tax = cgst.plus(sgst).plus(igst);
  return {
    position, description: l.description, hsn: (l.hsn ?? "").trim(), unit: l.unit ?? "Nos",
    quantity: qty.toString(), rate: r2(rate).toFixed(2), discountPct: pct.toString(), discount: discount.toFixed(2), gross: gross.toFixed(2), taxable: taxable.toFixed(2),
    gstRate: gstRate.toString(), taxType, cgst: cgst.toFixed(2), sgst: sgst.toFixed(2), igst: igst.toFixed(2), tax: tax.toFixed(2), amount: taxable.plus(tax).toFixed(2),
  };
}

export function computeInvoice(input: { sellerState: string; placeOfSupply: string; lines: LineInput[]; roundTotal?: boolean }): InvoiceTotals {
  const supplyType = supplyTypeOf(input.sellerState, input.placeOfSupply);
  const lines = input.lines.map((l, i) => computeLine(l, i + 1, supplyType));
  const subtotal = sum(lines.map((l) => l.gross));
  const discountTotal = sum(lines.map((l) => l.discount));
  const taxableValue = sum(lines.map((l) => l.taxable));
  const cgst = sum(lines.map((l) => l.cgst)), sgst = sum(lines.map((l) => l.sgst)), igst = sum(lines.map((l) => l.igst));
  const taxTotal = cgst.plus(sgst).plus(igst);
  const exact = taxableValue.plus(taxTotal);
  const grand = input.roundTotal === false ? exact : r0(exact);
  const roundOff = grand.minus(exact);

  const groups = new Map<string, InvoiceTotals["hsnSummary"][number]>();
  for (const l of lines) {
    const key = `${l.hsn}|${l.gstRate}|${l.taxType}`;
    const g = groups.get(key) ?? { hsn: l.hsn, gstRate: l.gstRate, taxType: l.taxType, taxable: "0", cgst: "0", sgst: "0", igst: "0", tax: "0" };
    g.taxable = D(g.taxable).plus(l.taxable).toFixed(2); g.cgst = D(g.cgst).plus(l.cgst).toFixed(2); g.sgst = D(g.sgst).plus(l.sgst).toFixed(2);
    g.igst = D(g.igst).plus(l.igst).toFixed(2); g.tax = D(g.tax).plus(l.tax).toFixed(2);
    groups.set(key, g);
  }
  return {
    supplyType, lines,
    subtotal: subtotal.toFixed(2), discountTotal: discountTotal.toFixed(2), taxableValue: taxableValue.toFixed(2),
    cgst: cgst.toFixed(2), sgst: sgst.toFixed(2), igst: igst.toFixed(2), taxTotal: taxTotal.toFixed(2),
    roundOff: roundOff.toFixed(2), total: grand.toFixed(2), hsnSummary: [...groups.values()],
  };
}

/** The INR value of a foreign-currency total. */
export const toInr = (total: Num, exchangeRate: Num) => { const x = D(exchangeRate); return r2(D(total).times(x.isZero() ? 1 : x)).toFixed(2); };

export type Mismatch = { field: string; expected: string; got: string };
/**
 * Recomputes everything from the lines and compares it with the totals someone supplied (the form, or an imported record).
 * Returns the list of mismatches; an empty list means the document is internally consistent.
 */
export function checkTotals(computed: InvoiceTotals, claimed: Partial<Record<"subtotal" | "discountTotal" | "taxableValue" | "cgst" | "sgst" | "igst" | "roundOff" | "total", Num>>): Mismatch[] {
  const out: Mismatch[] = [];
  for (const k of Object.keys(claimed) as (keyof typeof claimed)[]) {
    const got = claimed[k];
    if (got === undefined || got === null) continue;
    const expected = computed[k as keyof InvoiceTotals] as string;
    if (!eq(expected, got)) out.push({ field: k, expected, got: r2(got).toFixed(2) });
  }
  return out;
}

/** Sanity checks on the computed invoice itself (independent of any claimed totals). */
export function selfCheck(t: InvoiceTotals): Mismatch[] {
  const out: Mismatch[] = [];
  const lineSum = sum(t.lines.map((l) => l.amount)).plus(t.roundOff);
  if (!eq(lineSum, t.total)) out.push({ field: "total", expected: lineSum.toFixed(2), got: t.total });
  if (!eq(D(t.taxableValue).plus(t.taxTotal).plus(t.roundOff), t.total)) out.push({ field: "total", expected: D(t.taxableValue).plus(t.taxTotal).plus(t.roundOff).toFixed(2), got: t.total });
  if (!eq(D(t.subtotal).minus(t.discountTotal), t.taxableValue)) out.push({ field: "taxableValue", expected: D(t.subtotal).minus(t.discountTotal).toFixed(2), got: t.taxableValue });
  if (t.supplyType === "INTRA" && !eq(t.cgst, t.sgst)) out.push({ field: "sgst", expected: t.cgst, got: t.sgst });
  if (t.supplyType !== "INTRA" && (!D(t.cgst).isZero() || !D(t.sgst).isZero())) out.push({ field: "cgst", expected: "0.00", got: t.cgst });
  if (t.supplyType === "INTRA" && !D(t.igst).isZero()) out.push({ field: "igst", expected: "0.00", got: t.igst });
  return out;
}
