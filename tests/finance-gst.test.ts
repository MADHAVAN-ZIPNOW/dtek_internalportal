import { describe, expect, it } from "vitest";
import { checkTotals, computeInvoice, selfCheck, supplyTypeOf, toInr } from "@/lib/finance/gst";
import { gstinCheckChar, isValidGstin, isValidPan, fyOf, quarterOf, formatNumber, stateCodeOf, ageingBucket } from "@/lib/finance/india";
import { inr } from "@/lib/finance/money";

// The worked example from the brief: 3 months at 25,000 + 40 hours at 2,500, 18% GST.
const LINES = [
  { description: "Website maintenance", hsn: "998314", quantity: 3, unit: "Month", rate: 25000, gstRate: 18 },
  { description: "Consulting", hsn: "998311", quantity: 40, unit: "Hour", rate: 2500, gstRate: 18 },
];

describe("GST: intra-state (seller state = place of supply)", () => {
  const t = computeInvoice({ sellerState: "29", placeOfSupply: "29", lines: LINES });
  it("splits tax into CGST + SGST, no IGST", () => {
    expect(t.supplyType).toBe("INTRA");
    expect(t.taxableValue).toBe("175000.00");
    expect(t.cgst).toBe("15750.00");
    expect(t.sgst).toBe("15750.00");
    expect(t.igst).toBe("0.00");
    expect(t.total).toBe("206500.00");
    expect(t.roundOff).toBe("0.00");
  });
  it("is internally consistent", () => expect(selfCheck(t)).toEqual([]));
});

describe("GST: inter-state", () => {
  const t = computeInvoice({ sellerState: "29", placeOfSupply: "27", lines: LINES });
  it("charges IGST only", () => {
    expect(t.supplyType).toBe("INTER");
    expect(t.igst).toBe("31500.00");
    expect(t.cgst).toBe("0.00");
    expect(t.sgst).toBe("0.00");
    expect(t.total).toBe("206500.00");
  });
  it("is internally consistent", () => expect(selfCheck(t)).toEqual([]));
});

describe("GST: discount and round-off", () => {
  it("applies a percentage discount before tax and rounds the total to the rupee", () => {
    // 3 x 333.33 = 999.99; 10% = 99.999 -> 100.00; taxable 899.99; 18% intra: 80.9991 -> 81.00 each; exact 1061.99 -> 1062, round-off +0.01
    const t = computeInvoice({ sellerState: "29", placeOfSupply: "29", lines: [{ description: "x", quantity: 3, rate: "333.33", discountPct: 10, gstRate: 18 }] });
    expect(t.subtotal).toBe("999.99");
    expect(t.discountTotal).toBe("100.00");
    expect(t.taxableValue).toBe("899.99");
    expect(t.cgst).toBe("81.00");
    expect(t.sgst).toBe("81.00");
    expect(t.total).toBe("1062.00");
    expect(t.roundOff).toBe("0.01");
    expect(selfCheck(t)).toEqual([]);
  });
  it("rounds down when the paise are below 50 (negative round-off)", () => {
    // taxable 1000.00 at 5% inter = 50.00 -> 1050.00; use 100.40 at 0% -> 100.40 -> 100.00, round-off -0.40
    const t = computeInvoice({ sellerState: "29", placeOfSupply: "27", lines: [{ description: "x", quantity: 1, rate: "100.40", gstRate: 0 }] });
    expect(t.total).toBe("100.00");
    expect(t.roundOff).toBe("-0.40");
  });
  it("uses a flat discount when no percentage is given and never lets it exceed the line", () => {
    const t = computeInvoice({ sellerState: "29", placeOfSupply: "29", lines: [{ description: "x", quantity: 2, rate: 500, discount: 5000, gstRate: 18 }] });
    expect(t.discountTotal).toBe("1000.00");
    expect(t.taxableValue).toBe("0.00");
  });
  it("can skip rounding", () => {
    const t = computeInvoice({ sellerState: "29", placeOfSupply: "27", lines: [{ description: "x", quantity: 1, rate: "100.40", gstRate: 0 }], roundTotal: false });
    expect(t.total).toBe("100.40");
    expect(t.roundOff).toBe("0.00");
  });
  it("is decimal-safe: 0.1 + 0.2 style sums do not drift", () => {
    const t = computeInvoice({ sellerState: "29", placeOfSupply: "29", lines: Array.from({ length: 10 }, () => ({ description: "x", quantity: 1, rate: "0.10", gstRate: 0 })), roundTotal: false });
    expect(t.taxableValue).toBe("1.00");
  });
});

describe("GST: exempt, nil-rated and zero-rated lines", () => {
  const t = computeInvoice({
    sellerState: "29", placeOfSupply: "27",
    lines: [
      { description: "Taxable", quantity: 1, rate: 1000, gstRate: 18 },
      { description: "Exempt", quantity: 1, rate: 1000, taxType: "EXEMPT" },
      { description: "Nil rated", quantity: 1, rate: 1000, taxType: "NIL_RATED" },
      { description: "Zero rated", quantity: 1, rate: 1000, taxType: "ZERO_RATED", gstRate: 18 },
    ],
  });
  it("charges tax on the taxable line only", () => {
    expect(t.igst).toBe("180.00");
    expect(t.taxableValue).toBe("4000.00");
    expect(t.total).toBe("4180.00");
    expect(t.lines.map((l) => l.tax)).toEqual(["180.00", "0.00", "0.00", "0.00"]);
  });
  it("keeps them separate in the HSN summary", () => expect(t.hsnSummary.length).toBe(4));
});

describe("GST: place of supply", () => {
  it("decides the supply type", () => {
    expect(supplyTypeOf("29", "29")).toBe("INTRA");
    expect(supplyTypeOf("29", "07")).toBe("INTER");
    expect(supplyTypeOf("29", "96")).toBe("EXPORT");
  });
  it("treats an export as IGST", () => {
    const t = computeInvoice({ sellerState: "29", placeOfSupply: "96", lines: [{ description: "x", quantity: 1, rate: 1000, gstRate: 18 }] });
    expect(t.igst).toBe("180.00");
    expect(t.cgst).toBe("0.00");
  });
  it("converts a foreign total to INR", () => expect(toInr("1180.00", "83.25")).toBe("98235.00"));
});

describe("totals check", () => {
  const t = computeInvoice({ sellerState: "29", placeOfSupply: "29", lines: LINES });
  it("passes when the supplied totals match", () => expect(checkTotals(t, { taxableValue: "175000", cgst: "15750.00", total: 206500 })).toEqual([]));
  it("flags every mismatch", () => {
    const m = checkTotals(t, { taxableValue: "175000", cgst: "15000", total: "206000" });
    expect(m.map((x) => x.field)).toEqual(["cgst", "total"]);
    expect(m[1]).toMatchObject({ expected: "206500.00", got: "206000.00" });
  });
});

describe("HSN summary", () => {
  it("groups lines with the same HSN and rate", () => {
    const t = computeInvoice({ sellerState: "29", placeOfSupply: "29", lines: [{ description: "a", hsn: "9983", quantity: 1, rate: 100 }, { description: "b", hsn: "9983", quantity: 1, rate: 200 }] });
    expect(t.hsnSummary).toHaveLength(1);
    expect(t.hsnSummary[0]).toMatchObject({ hsn: "9983", taxable: "300.00", cgst: "27.00", sgst: "27.00" });
  });
});

describe("India helpers", () => {
  it("validates the GSTIN checksum and rejects placeholders", () => {
    const first14 = "29ABCDE1234F1Z";
    const good = first14 + gstinCheckChar(first14);
    expect(isValidGstin(good)).toBe(true);
    expect(isValidGstin(good.slice(0, 14) + (good[14] === "A" ? "B" : "A"))).toBe(false);
    expect(isValidGstin("29XXXXX")).toBe(false);
    expect(isValidGstin("99ABCDE1234F1Z5")).toBe(false);
    expect(isValidGstin("")).toBe(false);
  });
  it("validates PAN", () => { expect(isValidPan("ABCDE1234F")).toBe(true); expect(isValidPan("ABCDE12345")).toBe(false); });
  it("works out the financial year and quarter", () => {
    expect(fyOf("2026-04-01")).toBe("2026-27");
    expect(fyOf("2027-03-31")).toBe("2026-27");
    expect(fyOf("2026-03-31")).toBe("2025-26");
    expect(quarterOf("2026-04-15")).toBe(1);
    expect(quarterOf("2026-12-04")).toBe(3);
    expect(quarterOf("2027-02-01")).toBe(4);
  });
  it("formats the invoice number", () => expect(formatNumber("NXT", "2026-27", 1)).toBe("NXT/2026-27/0001"));
  it("reads state names and codes", () => { expect(stateCodeOf("Karnataka")).toBe("29"); expect(stateCodeOf("29-Karnataka")).toBe("29"); expect(stateCodeOf("Atlantis")).toBe(""); });
  it("buckets ageing", () => { expect(ageingBucket(0)).toBe("0-30"); expect(ageingBucket(31)).toBe("31-60"); expect(ageingBucket(90)).toBe("61-90"); expect(ageingBucket(91)).toBe("90+"); });
  it("groups rupees the Indian way", () => { expect(inr("1234567.5")).toBe("₹12,34,567.50"); expect(inr(-1000)).toBe("-₹1,000.00"); expect(inr(999)).toBe("₹999.00"); });
});
