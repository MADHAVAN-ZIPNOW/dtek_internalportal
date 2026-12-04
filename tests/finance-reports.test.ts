import { describe, expect, it } from "vitest";
import { ageingByParty, ageingColumn, bucketByMonth, cashFlowByMonth, csvSafe, daysOverdue, fyMonths, groupSum, gstPayable, gstTotals, monthsBetween, runningTotal, utiliseItc } from "@/lib/finance/reports-math";

const today = new Date(2026, 11, 4); // 4 Dec 2026

describe("financial year months", () => {
  it("runs April to March", () => {
    const m = fyMonths("2026-27");
    expect(m).toHaveLength(12);
    expect(m[0]).toEqual({ key: "2026-04", label: "Apr" });
    expect(m[8]).toEqual({ key: "2026-12", label: "Dec" });
    expect(m[11]).toEqual({ key: "2027-03", label: "Mar" });
  });
  it("lists the months of a custom range", () => expect(monthsBetween(new Date(2026, 10, 15), new Date(2027, 0, 2)).map((x) => x.key)).toEqual(["2026-11", "2026-12", "2027-01"]));
  it("buckets by month and ignores dates outside", () => {
    const b = bucketByMonth([{ date: "2026-04-10", amount: "100.10" }, { date: "2026-04-30", amount: "0.20" }, { date: "2025-01-01", amount: 5 }], fyMonths("2026-27"));
    expect(b["2026-04"]!.toFixed(2)).toBe("100.30");
    expect(b["2026-05"]!.toFixed(2)).toBe("0.00");
  });
  it("groups and sorts, largest first", () => {
    const g = groupSum([{ c: "a", v: 1 }, { c: "b", v: 5 }, { c: "a", v: 2 }], (x) => x.c, (x) => x.v);
    expect(g.map((x) => [x.name, x.value.toString()])).toEqual([["b", "5"], ["a", "3"]]);
  });
});

describe("receivables / payables ageing", () => {
  it("counts days past the due date", () => {
    expect(daysOverdue("2026-12-04", today)).toBe(0);
    expect(daysOverdue("2026-12-05", today)).toBe(0);
    expect(daysOverdue("2026-11-04", today)).toBe(30);
  });
  it("puts not-yet-due in its own column and the rest in 0-30 / 31-60 / 61-90 / 90+", () => {
    expect(ageingColumn("2026-12-10", today)).toBe("Not due");
    expect(ageingColumn("2026-12-04", today)).toBe("Not due");
    expect(ageingColumn("2026-12-03", today)).toBe("0-30");
    expect(ageingColumn("2026-11-03", today)).toBe("31-60");
    expect(ageingColumn("2026-10-04", today)).toBe("61-90");
    expect(ageingColumn("2026-09-03", today)).toBe("90+");
  });
  it("builds a party x bucket table with totals and drops settled rows", () => {
    const t = ageingByParty([
      { party: "Acme", due: "2026-12-20", outstanding: "1000.50" },
      { party: "Acme", due: "2026-11-20", outstanding: "500" },
      { party: "Zed", due: "2026-06-01", outstanding: "250" },
      { party: "Paid", due: "2026-06-01", outstanding: "0" },
    ], today);
    expect(t.rows.map((r) => r.party)).toEqual(["Acme", "Zed"]);
    expect(t.rows[0]!.cols["Not due"].toFixed(2)).toBe("1000.50");
    expect(t.rows[0]!.cols["0-30"].toFixed(2)).toBe("500.00");
    expect(t.totals["90+"].toFixed(2)).toBe("250.00");
    expect(t.grandTotal.toFixed(2)).toBe("1750.50");
  });
});

describe("GST totals and payable", () => {
  const rows = [
    { kind: "OUTPUT" as const, head: "CGST", amount: "9000.00" }, { kind: "OUTPUT" as const, head: "SGST", amount: "9000.00" }, { kind: "OUTPUT" as const, head: "IGST", amount: "4000.00" },
    { kind: "INPUT" as const, head: "CGST", amount: "2500.00" }, { kind: "INPUT" as const, head: "SGST", amount: "2500.00" }, { kind: "INPUT" as const, head: "IGST", amount: "500.00" },
    { kind: "TDS_DEDUCTED" as const, head: "TDS", amount: "999" },
  ];
  it("ignores TDS and splits output / input per head", () => {
    const t = gstTotals(rows);
    expect(t.outputTotal.toFixed(2)).toBe("22000.00");
    expect(t.inputTotal.toFixed(2)).toBe("5500.00");
    expect(t.output.igst.toFixed(2)).toBe("4000.00");
  });
  it("is output minus input credit", () => expect(gstPayable(rows).toFixed(2)).toBe("16500.00"));
  it("goes negative when credit exceeds tax", () => expect(gstPayable([{ kind: "INPUT", head: "IGST", amount: 100 }]).toFixed(2)).toBe("-100.00"));
});

describe("input tax credit utilisation (section 49(5) order)", () => {
  it("uses IGST credit first against IGST, then CGST, then SGST", () => {
    const r = utiliseItc({ igst: 1000, cgst: 500, sgst: 500 }, { igst: 1200, cgst: 0, sgst: 0 });
    expect(r.paid.igst.igst.toFixed(2)).toBe("1000.00");
    expect(r.paid.cgst.igst.toFixed(2)).toBe("200.00");
    expect(r.paid.cgst.cash.toFixed(2)).toBe("300.00");
    expect(r.paid.sgst.cash.toFixed(2)).toBe("500.00");
    expect(r.cashTotal.toFixed(2)).toBe("800.00");
  });
  it("uses CGST credit on CGST then IGST, SGST credit on SGST then IGST, never CGST against SGST", () => {
    const r = utiliseItc({ igst: 300, cgst: 100, sgst: 100 }, { igst: 0, cgst: 150, sgst: 400 });
    expect(r.paid.cgst.cgst.toFixed(2)).toBe("100.00");
    expect(r.paid.igst.cgst.toFixed(2)).toBe("50.00");
    expect(r.paid.sgst.sgst.toFixed(2)).toBe("100.00");
    expect(r.paid.igst.sgst.toFixed(2)).toBe("250.00");
    expect(r.paid.sgst.cgst.toFixed(2)).toBe("0.00");
    expect(r.cashTotal.toFixed(2)).toBe("0.00");
    expect(r.remainingCredit.sgst.toFixed(2)).toBe("50.00");
  });
  it("carries unused credit forward and pays the rest in cash", () => {
    const r = utiliseItc({ igst: 0, cgst: 100, sgst: 100 }, { igst: 0, cgst: 400, sgst: 20 });
    expect(r.remainingCredit.cgst.toFixed(2)).toBe("300.00");
    expect(r.paid.sgst.cash.toFixed(2)).toBe("80.00");
    expect(r.cashTotal.toFixed(2)).toBe("80.00");
  });
});

describe("running balance and cash flow", () => {
  it("accumulates in order", () => expect(runningTotal([1, -2, 5], (x) => x, 10).map((r) => r.running.toString())).toEqual(["11", "9", "14"]));
  it("carries the closing cash from month to month", () => {
    const months = fyMonths("2026-27").slice(0, 3);
    const cf = cashFlowByMonth([{ date: "2026-04-05", amount: 1000 }, { date: "2026-06-05", amount: 500 }], [{ date: "2026-05-10", amount: 1500 }], months, 200);
    expect(cf.map((m) => m.closing.toString())).toEqual(["1200", "-300", "200"]);
    expect(cf[1]!.net.toString()).toBe("-1500");
  });
});

describe("csv / spreadsheet formula safety", () => {
  it("quotes cells that could run as a formula", () => {
    expect(csvSafe("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(csvSafe("+91 98765")).toBe("'+91 98765");
    expect(csvSafe("@cmd")).toBe("'@cmd");
    expect(csvSafe("-cmd|calc")).toBe("'-cmd|calc");
  });
  it("leaves normal text and negative numbers alone", () => {
    expect(csvSafe("Acme Pvt Ltd")).toBe("Acme Pvt Ltd");
    expect(csvSafe("-1234.50")).toBe("-1234.50");
    expect(csvSafe(null)).toBe("");
  });
});

import { diffValues, flattenValue } from "@/lib/finance/reports-math";
describe("audit diff", () => {
  it("flattens nested values", () => expect(flattenValue({ a: { b: 1 }, c: [2, 3], d: null })).toEqual({ "a.b": "1", "c.0": "2", "c.1": "3", d: "" }));
  it("lists changed fields first and marks added / removed", () => {
    const d = diffValues({ status: "DRAFT", total: "100.00", gone: "x", updatedAt: "1" }, { status: "SENT", total: "100.00", added: "y", updatedAt: "2" });
    expect(d.map((r) => r.field)).toEqual(expect.arrayContaining(["status", "gone", "added", "total"]));
    expect(d.find((r) => r.field === "status")).toMatchObject({ before: "DRAFT", after: "SENT", changed: true });
    expect(d.find((r) => r.field === "total")!.changed).toBe(false);
    expect(d.find((r) => r.field === "added")).toMatchObject({ before: null, after: "y" });
    expect(d.find((r) => r.field === "updatedAt")).toBeUndefined();
    expect(d[d.length - 1]!.changed).toBe(false);
  });
  it("handles a create (no before) and a delete (no after)", () => {
    expect(diffValues(undefined, { a: 1 })).toEqual([{ field: "a", before: null, after: "1", changed: true }]);
    expect(diffValues({ a: 1 }, undefined)).toEqual([{ field: "a", before: "1", after: null, changed: true }]);
  });
});
