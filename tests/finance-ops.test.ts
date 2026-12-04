import { describe, expect, it } from "vitest";
import { dedupeKey, matchCandidates, parseCsv, parseStatement, parseStatementAmount, parseStatementDate } from "@/lib/finance/bank-csv";
import { billOutstanding, billStatusFor, billTax, budgetMath, suppressSmallGroups, tdsAmount } from "@/lib/finance/ops";

describe("CSV parsing", () => {
  it("handles quotes, embedded commas, doubled quotes and CRLF", () => {
    const rows = parseCsv('Date,Description,Amount\r\n01/04/2026,"ACME, Pvt ""Ltd""",1000\r\n');
    expect(rows).toEqual([["Date", "Description", "Amount"], ["01/04/2026", 'ACME, Pvt "Ltd"', "1000"]]);
  });
  it("detects semicolons and tabs", () => {
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("strips a byte-order mark and blank lines", () => expect(parseCsv("﻿a,b\n\n1,2\n")).toEqual([["a", "b"], ["1", "2"]]));
});

describe("statement dates and amounts", () => {
  it("reads day-first and ISO dates", () => {
    expect(parseStatementDate("04/12/2026")).toBe("2026-12-04");
    expect(parseStatementDate("4-12-26")).toBe("2026-12-04");
    expect(parseStatementDate("2026-12-04")).toBe("2026-12-04");
    expect(parseStatementDate("04 Dec 2026")).toBe("2026-12-04");
    expect(parseStatementDate("31/02/2026")).toBeNull();
    expect(parseStatementDate("hello")).toBeNull();
  });
  it("reads Indian grouping, brackets and Dr/Cr", () => {
    expect(parseStatementAmount("1,23,456.50")).toBe("123456.50");
    expect(parseStatementAmount("₹ 1,000")).toBe("1000.00");
    expect(parseStatementAmount("(500.00)")).toBe("-500.00");
    expect(parseStatementAmount("750 Dr")).toBe("-750.00");
    expect(parseStatementAmount("-20")).toBe("-20.00");
    expect(parseStatementAmount("")).toBe("0");
    expect(parseStatementAmount("abc")).toBeNull();
  });
});

describe("statement parsing", () => {
  const debitCredit = "Txn Date,Narration,Chq/Ref No,Withdrawal Amt,Deposit Amt\n01/04/2026,UPI to Vendor,UTR1,\"1,500.00\",\n02/04/2026,Customer receipt,UTR2,,\"2,00,000.00\"\n";
  it("reads separate debit and credit columns (money out is negative)", () => {
    const p = parseStatement(debitCredit);
    expect(p.headerError).toBeUndefined();
    expect(p.rows.map((r) => [r.date, r.amount, r.reference])).toEqual([["2026-04-01", "-1500.00", "UTR1"], ["2026-04-02", "200000.00", "UTR2"]]);
  });
  it("reads a single signed Amount column", () => {
    const p = parseStatement("Date,Description,Amount\n2026-04-01,Rent,-25000\n2026-04-03,Refund,300\n");
    expect(p.rows.map((r) => r.amount)).toEqual(["-25000.00", "300.00"]);
  });
  it("does not mistake the Description column for Credit", () => {
    const p = parseStatement("Date,Description,Debit,Credit\n01/04/2026,Cash deposit,,500\n");
    expect(p.rows[0]).toMatchObject({ description: "Cash deposit", amount: "500.00" });
  });
  it("reports a row-level error instead of importing a bad row", () => {
    const p = parseStatement("Date,Description,Amount\n99/99/2026,Bad date,10\n01/04/2026,,10\n01/04/2026,Zero,0\n01/04/2026,Not a number,abc\n01/04/2026,Good,10\n");
    expect(p.rows.map((r) => !!r.error)).toEqual([true, true, true, true, false]);
  });
  it("rejects a file with no recognisable columns", () => {
    expect(parseStatement("a,b\n1,2").headerError).toMatch(/Date and Description/);
    expect(parseStatement("Date,Description\n1,2").headerError).toMatch(/Debit/);
  });
  it("builds a duplicate key that ignores case and decimals", () => expect(dedupeKey("2026-04-01", "100", " UTR1 ")).toBe(dedupeKey("2026-04-01", "100.00", "utr1")));
});

describe("reconciliation matching", () => {
  const pool = [
    { type: "PAYMENT" as const, id: "p1", date: "2026-04-02", amount: "1500.00", signed: "-1500.00", label: "Paid BILL/1" },
    { type: "PAYMENT" as const, id: "p2", date: "2026-04-20", amount: "1500.00", signed: "-1500.00", label: "too far" },
    { type: "PAYMENT" as const, id: "p3", date: "2026-04-01", amount: "1500.00", signed: "1500.00", label: "wrong direction" },
    { type: "BILL" as const, id: "b1", date: "2026-04-01", amount: "1500.004", signed: "-1500.004", label: "within a paisa" },
  ];
  it("matches on amount within 0.01 and date within 5 days, nearest date first", () => {
    const m = matchCandidates({ date: "2026-04-01", amount: "-1500.00" }, pool);
    expect(m.map((c) => c.id)).toEqual(["b1", "p1"]);
  });
  it("does not leak the signed helper field", () => expect(Object.keys(matchCandidates({ date: "2026-04-01", amount: "-1500" }, pool)[0]!)).not.toContain("signed"));
});

describe("TDS and bill maths", () => {
  it("computes TDS half-up to 2 places", () => {
    expect(tdsAmount("100000", "10")).toBe("10000.00");
    expect(tdsAmount("12345.67", "2")).toBe("246.91");   // 246.9134
    expect(tdsAmount("1000.25", "1")).toBe("10.00");     // 10.0025
    expect(tdsAmount("1050", "1")).toBe("10.50");
  });
  it("splits bill GST by state", () => {
    expect(billTax("10000", 18, "29", "29")).toMatchObject({ supply: "INTRA", cgst: "900.00", sgst: "900.00", igst: "0.00", total: "11800.00" });
    expect(billTax("10000", 18, "27", "29")).toMatchObject({ supply: "INTER", cgst: "0.00", igst: "1800.00", total: "11800.00" });
    expect(billTax("10000", 0, "27", "29").total).toBe("10000.00");
  });
  it("settles a bill when paid + TDS covers the total", () => {
    expect(billStatusFor("11800", "1000", "0")).toBe("APPROVED");
    expect(billStatusFor("11800", "1000", "5000")).toBe("PARTIALLY_PAID");
    expect(billStatusFor("11800", "1000", "10800")).toBe("PAID");
    expect(billOutstanding("11800", "1000", "5000")).toBe("5800.00");
  });
});

describe("budget actual vs planned", () => {
  it("classifies OK, WARNING and OVER", () => {
    expect(budgetMath("100000", "50000")).toEqual({ variance: "50000.00", utilisation: 50, status: "OK" });
    expect(budgetMath("100000", "80000").status).toBe("WARNING");
    expect(budgetMath("100000", "100000").status).toBe("WARNING");
    expect(budgetMath("100000", "100000.01").status).toBe("OVER");
    expect(budgetMath("100000", "120000")).toMatchObject({ variance: "-20000.00", utilisation: 120, status: "OVER" });
  });
  it("handles a zero plan", () => {
    expect(budgetMath("0", "0").status).toBe("OK");
    expect(budgetMath("0", "10").status).toBe("OVER");
  });
});

describe("payroll small-group suppression", () => {
  const g = (name: string, headcount: number, gross: number) => ({ name, headcount, gross, deductions: gross / 10, net: gross * 0.9 });
  it("merges departments under 3 people and shows the merged group when it reaches 3", () => {
    const rows = suppressSmallGroups([g("Engineering", 20, 2000000), g("Finance", 2, 200000), g("Legal", 1, 150000)]);
    expect(rows.map((r) => r.name)).toEqual(["Engineering", "Other (small teams)"]);
    expect(rows[1]).toMatchObject({ headcount: 3, gross: 350000 });
    expect(rows[1]!.hidden).toBeUndefined();
  });
  it("hides the figures when the merged group is still under 3 (one person's pay must not show)", () => {
    const rows = suppressSmallGroups([g("Engineering", 20, 2000000), g("Legal", 1, 150000)]);
    expect(rows[1]).toMatchObject({ name: "Other (small teams)", hidden: true, gross: 0, net: 0, deductions: 0 });
  });
  it("keeps big groups untouched and sorted by cost", () => {
    const rows = suppressSmallGroups([g("A", 3, 100), g("B", 5, 900)]);
    expect(rows.map((r) => r.name)).toEqual(["B", "A"]);
  });
});
