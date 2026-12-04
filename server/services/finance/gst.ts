/**
 * GST and tax preparation reports: CGST / SGST / IGST ledger with ITC utilisation, HSN summary, GSTR-1 and GSTR-3B preparation data, TDS tracking.
 * Tax amounts come from the tax ledger (TaxLedgerEntry); the supply details (HSN, rate, quantity, exempt / nil / zero-rated) come from the invoice lines,
 * because a line with no tax never reaches the ledger but still belongs in GSTR-1 and GSTR-3B. These are preparation aids only.
 */
import { db } from "@/lib/db";
import { D, Decimal, num, sum, type Num } from "@/lib/finance/money";
import { isValidGstin, normGstin, placeLabel, stateCodeOf } from "@/lib/finance/india";
import { gstTotals, groupSum, runningTotal, utiliseItc, type Report, type ReportRow } from "@/lib/finance/reports-math";
import { ISSUED, inrOf, loadLedger, parsePeriod, parseRange, rangeLabel } from "./reports";

export const GST_NOTE = "Preparation data only. Verify before filing on the GST portal.";
const money = (d: Num) => num(d);
const tc = (key: string, label: string) => ({ key, label, kind: "text" as const });
const mc = (key: string, label: string) => ({ key, label, kind: "money" as const });
const nc = (key: string, label: string) => ({ key, label, kind: "number" as const });
const dc = (key: string, label: string) => ({ key, label, kind: "date" as const });
const jget = (j: unknown, key: string): string => (j && typeof j === "object" && key in j ? String((j as Record<string, unknown>)[key] ?? "") : "");
const day = (d: Date) => d.toISOString().slice(0, 10);

/* ------------------------------------------------------------------ outward supplies from invoice lines */

type Supply = {
  invoiceId: string; number: string; date: Date; pos: string; reverseCharge: boolean; invoiceValue: Decimal; customer: string; gstin: string;
  hsn: string; unit: string; qty: Decimal; rate: Decimal; type: string; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal;
};
async function outwardSupplies(from: Date, to: Date): Promise<Supply[]> {
  const rows = await db.invoiceItem.findMany({
    where: { invoice: { ...ISSUED, invoiceDate: { gte: from, lte: to } } },
    orderBy: [{ invoice: { invoiceDate: "asc" } }, { position: "asc" }],
    select: {
      hsn: true, unit: true, quantity: true, taxable: true, gstRate: true, taxType: true, cgst: true, sgst: true, igst: true,
      invoice: { select: { id: true, number: true, invoiceDate: true, placeOfSupply: true, reverseCharge: true, totalInr: true, exchangeRate: true, billTo: true, customer: { select: { name: true, gstin: true } } } },
    },
  });
  return rows.map((r) => {
    const x = r.invoice.exchangeRate;
    return {
      invoiceId: r.invoice.id, number: r.invoice.number ?? "", date: r.invoice.invoiceDate, pos: stateCodeOf(r.invoice.placeOfSupply), reverseCharge: r.invoice.reverseCharge,
      invoiceValue: r.invoice.totalInr, customer: r.invoice.customer?.name || jget(r.invoice.billTo, "name") || "Unknown customer",
      gstin: normGstin(jget(r.invoice.billTo, "gstin") || r.invoice.customer?.gstin || ""),
      hsn: r.hsn.trim(), unit: r.unit, qty: r.quantity, rate: r.gstRate, type: r.taxType,
      taxable: inrOf(r.taxable, x), cgst: inrOf(r.cgst, x), sgst: inrOf(r.sgst, x), igst: inrOf(r.igst, x),
    };
  });
}

function hsnSection(items: Supply[]) {
  const m = new Map<string, { hsn: string; unit: string; type: string; rate: Decimal; qty: Decimal; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal }>();
  for (const s of items) {
    const k = `${s.hsn}|${s.unit}|${s.rate.toString()}|${s.type}`;
    const g = m.get(k) ?? { hsn: s.hsn, unit: s.unit, type: s.type, rate: s.rate, qty: new Decimal(0), taxable: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0), igst: new Decimal(0) };
    g.qty = g.qty.plus(s.qty); g.taxable = g.taxable.plus(s.taxable); g.cgst = g.cgst.plus(s.cgst); g.sgst = g.sgst.plus(s.sgst); g.igst = g.igst.plus(s.igst);
    m.set(k, g);
  }
  const rows = [...m.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate.comparedTo(b.rate));
  const tax = (g: (typeof rows)[number]) => g.cgst.plus(g.sgst).plus(g.igst);
  return {
    title: "HSN / SAC summary",
    columns: [tc("hsn", "HSN / SAC"), tc("unit", "Unit"), nc("qty", "Quantity"), tc("type", "Supply type"), nc("rate", "GST rate (%)"), mc("taxable", "Taxable value"), mc("igst", "IGST"), mc("cgst", "CGST"), mc("sgst", "SGST"), mc("value", "Total value")],
    rows: rows.map((g) => ({ hsn: g.hsn || "Not specified", unit: g.unit, qty: g.qty.toNumber(), type: g.type === "TAXABLE" ? "Taxable" : g.type === "ZERO_RATED" ? "Zero-rated" : g.type === "NIL_RATED" ? "Nil-rated" : "Exempt", rate: g.rate.toNumber(), taxable: money(g.taxable), igst: money(g.igst), cgst: money(g.cgst), sgst: money(g.sgst), value: money(g.taxable.plus(tax(g))) })) as ReportRow[],
    totals: { hsn: "Total", taxable: money(sum(rows.map((g) => g.taxable))), igst: money(sum(rows.map((g) => g.igst))), cgst: money(sum(rows.map((g) => g.cgst))), sgst: money(sum(rows.map((g) => g.sgst))), value: money(sum(rows.map((g) => g.taxable.plus(tax(g))))) } as ReportRow,
  };
}

export async function hsnSummaryReport(q: URLSearchParams): Promise<Report> {
  const p = parsePeriod(q);
  return { id: "hsn-summary", title: "HSN summary", subtitle: p.period, note: `Grouped from the lines of issued invoices, so exempt, nil-rated and zero-rated supplies are included. ${GST_NOTE}`, sections: [hsnSection(await outwardSupplies(p.from, p.to))] };
}

/* ------------------------------------------------------------------ ledger with ITC utilisation */

export async function gstLedgerReport(q: URLSearchParams): Promise<Report> {
  const p = parsePeriod(q);
  const rows = await loadLedger(p.from, p.to, ["OUTPUT", "INPUT"]);
  const t = gstTotals(rows);
  const heads = [["IGST", "igst"], ["CGST", "cgst"], ["SGST", "sgst"]] as const;
  const itc = utiliseItc(t.output, t.input);

  const ids = (type: string) => [...new Set(rows.filter((r) => r.refType === type).map((r) => r.refId))];
  const [invs, bills, exps] = await Promise.all([
    ids("INVOICE").length ? db.invoice.findMany({ where: { id: { in: ids("INVOICE") } }, select: { id: true, number: true } }) : [],
    ids("BILL").length ? db.bill.findMany({ where: { id: { in: ids("BILL") } }, select: { id: true, number: true } }) : [],
    ids("EXPENSE").length ? db.expense.findMany({ where: { id: { in: ids("EXPENSE") } }, select: { id: true, number: true } }) : [],
  ]);
  const doc = new Map<string, string>([...invs.map((x) => [x.id, x.number ?? "Draft"] as const), ...bills.map((x) => [x.id, x.number] as const), ...exps.map((x) => [x.id, x.number] as const)]);
  const shown = rows.slice(0, 1000);
  const run = runningTotal(shown, (r) => (r.kind === "OUTPUT" ? r.amount : D(r.amount).negated()));

  return {
    id: "gst-ledger", title: "GST ledger and ITC utilisation", subtitle: p.period, note: GST_NOTE,
    sections: [
      {
        title: "Summary by tax head", columns: [tc("head", "Tax head"), mc("output", "Output tax"), mc("input", "Input tax credit"), mc("net", "Net (output - input)")],
        rows: heads.map(([label, k]) => ({ head: label, output: money(t.output[k]), input: money(t.input[k]), net: money(t.output[k].minus(t.input[k])) })),
        totals: { head: "Total", output: money(t.outputTotal), input: money(t.inputTotal), net: money(t.outputTotal.minus(t.inputTotal)) },
      },
      {
        title: "Input tax credit utilisation", columns: [tc("head", "Liability"), mc("liability", "Output tax"), mc("igst", "Paid by IGST credit"), mc("cgst", "Paid by CGST credit"), mc("sgst", "Paid by SGST credit"), mc("cash", "Cash to pay")],
        rows: heads.map(([label, k]) => ({ head: label, liability: money(t.output[k]), igst: money(itc.paid[k].igst), cgst: money(itc.paid[k].cgst), sgst: money(itc.paid[k].sgst), cash: money(itc.paid[k].cash) })),
        totals: { head: "Total", liability: money(t.outputTotal), igst: money(sum(heads.map(([, k]) => itc.paid[k].igst))), cgst: money(sum(heads.map(([, k]) => itc.paid[k].cgst))), sgst: money(sum(heads.map(([, k]) => itc.paid[k].sgst))), cash: money(itc.cashTotal) },
      },
      { title: "Credit left to carry forward", columns: [tc("head", "Credit"), mc("amount", "Remaining")], rows: heads.map(([label, k]) => ({ head: label, amount: money(itc.remainingCredit[k]) })), totals: { head: "Total", amount: money(sum(heads.map(([, k]) => itc.remainingCredit[k]))) } },
      {
        title: `Ledger entries${rows.length > shown.length ? ` (first ${shown.length} of ${rows.length})` : ""}`,
        columns: [dc("date", "Date"), tc("type", "Type"), tc("head", "Head"), tc("party", "Party"), tc("document", "Document"), mc("taxable", "Taxable value"), mc("amount", "Tax"), mc("running", "Running net payable")],
        rows: run.map(({ item: r, running }) => ({ date: day(r.entryDate), type: r.kind === "OUTPUT" ? "Output" : "Input", head: r.head, party: r.partyName, document: doc.get(r.refId) ?? r.refType, taxable: money(r.taxable), amount: money(r.amount), running: money(running) })),
      },
    ],
  };
}

/* ------------------------------------------------------------------ GSTR-1 preparation */

export async function gstr1Report(q: URLSearchParams): Promise<Report> {
  const p = parsePeriod(q);
  const [items, docs] = await Promise.all([
    outwardSupplies(p.from, p.to),
    db.invoice.findMany({ where: { invoiceDate: { gte: p.from, lte: p.to }, number: { not: null }, voidedAt: null }, orderBy: { number: "asc" }, select: { number: true, status: true } }),
  ]);
  const rateKey = (s: Supply) => `${s.rate.toString()}|${s.type}`;
  const rateLabel = (s: Supply) => (s.type === "TAXABLE" ? s.rate.toNumber() : 0);

  const isExport = (s: Supply) => s.pos === "96";
  const b2b = items.filter((s) => !isExport(s) && isValidGstin(s.gstin));
  const exports = items.filter(isExport);
  const b2c = items.filter((s) => !isExport(s) && !isValidGstin(s.gstin));

  const perInvoice = (list: Supply[]) => {
    const m = new Map<string, { s: Supply; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal }>();
    for (const s of list) {
      const k = `${s.invoiceId}|${rateKey(s)}`;
      const g = m.get(k) ?? { s, taxable: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0), igst: new Decimal(0) };
      g.taxable = g.taxable.plus(s.taxable); g.cgst = g.cgst.plus(s.cgst); g.sgst = g.sgst.plus(s.sgst); g.igst = g.igst.plus(s.igst);
      m.set(k, g);
    }
    return [...m.values()];
  };
  const totalsRow = (label: string, g: { taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal }[]): ReportRow => ({ invoice: label, taxable: money(sum(g.map((x) => x.taxable))), igst: money(sum(g.map((x) => x.igst))), cgst: money(sum(g.map((x) => x.cgst))), sgst: money(sum(g.map((x) => x.sgst))) });
  const invCols = [tc("invoice", "Invoice no."), dc("date", "Date"), mc("value", "Invoice value"), tc("pos", "Place of supply"), tc("rc", "Reverse charge"), nc("rate", "Rate (%)"), mc("taxable", "Taxable value"), mc("igst", "IGST"), mc("cgst", "CGST"), mc("sgst", "SGST")];
  const invRow = (g: ReturnType<typeof perInvoice>[number]): ReportRow => ({ invoice: g.s.number, date: day(g.s.date), value: money(g.s.invoiceValue), pos: placeLabel(g.s.pos), rc: g.s.reverseCharge ? "Y" : "N", rate: rateLabel(g.s), taxable: money(g.taxable), igst: money(g.igst), cgst: money(g.cgst), sgst: money(g.sgst) });

  const b2bRows = perInvoice(b2b);
  const expRows = perInvoice(exports);
  const b2cM = new Map<string, { pos: string; rate: number; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal }>();
  for (const s of b2c) {
    const k = `${s.pos}|${rateKey(s)}`;
    const g = b2cM.get(k) ?? { pos: s.pos, rate: rateLabel(s), taxable: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0), igst: new Decimal(0) };
    g.taxable = g.taxable.plus(s.taxable); g.cgst = g.cgst.plus(s.cgst); g.sgst = g.sgst.plus(s.sgst); g.igst = g.igst.plus(s.igst);
    b2cM.set(k, g);
  }
  const b2cRows = [...b2cM.values()].sort((a, b) => a.pos.localeCompare(b.pos) || a.rate - b.rate);

  const issued = docs.map((d) => d.number!);
  const cancelled = docs.filter((d) => d.status === "CANCELLED").length;

  // things that will get a return rejected or need a second look
  const attention: ReportRow[] = [];
  const seen = new Set<string>();
  for (const s of items) {
    const flag = (issue: string) => { const k = `${s.invoiceId}|${issue}`; if (!seen.has(k)) { seen.add(k); attention.push({ invoice: s.number, party: s.customer, issue }); } };
    if (s.gstin && !isValidGstin(s.gstin)) flag("Customer GSTIN is not valid, so it is listed under B2C. Correct it to file as B2B.");
    if (!s.hsn) flag("A line has no HSN / SAC code.");
    if (!s.pos) flag("Place of supply is missing.");
  }

  return {
    id: "gstr1", title: "GSTR-1 preparation", subtitle: p.period,
    note: `B2C here is every supply to an unregistered buyer (the large / small split is not made). Credit and debit notes are not tracked. ${GST_NOTE}`,
    sections: [
      { title: "B2B invoices (registered buyers)", columns: [tc("gstin", "Buyer GSTIN"), tc("party", "Buyer"), ...invCols], rows: b2bRows.map((g) => ({ gstin: g.s.gstin, party: g.s.customer, ...invRow(g) })), totals: { ...totalsRow("Total", b2bRows) } },
      { title: "B2C supplies (unregistered buyers) by place of supply and rate", columns: [tc("pos", "Place of supply"), nc("rate", "Rate (%)"), mc("taxable", "Taxable value"), mc("igst", "IGST"), mc("cgst", "CGST"), mc("sgst", "SGST")], rows: b2cRows.map((g) => ({ pos: placeLabel(g.pos), rate: g.rate, taxable: money(g.taxable), igst: money(g.igst), cgst: money(g.cgst), sgst: money(g.sgst) })), totals: { pos: "Total", taxable: money(sum(b2cRows.map((g) => g.taxable))), igst: money(sum(b2cRows.map((g) => g.igst))), cgst: money(sum(b2cRows.map((g) => g.cgst))), sgst: money(sum(b2cRows.map((g) => g.sgst))) } },
      { title: "Exports", columns: invCols, rows: expRows.map(invRow), totals: { ...totalsRow("Total", expRows) } },
      hsnSection(items),
      { title: "Documents issued", columns: [tc("nature", "Nature of document"), tc("from", "From"), tc("to", "To"), nc("total", "Total issued"), nc("cancelled", "Cancelled")], rows: docs.length ? [{ nature: "Invoices for outward supply", from: issued[0]!, to: issued[issued.length - 1]!, total: issued.length, cancelled }] : [] },
      ...(attention.length ? [{ title: "Needs attention before filing", columns: [tc("invoice", "Invoice"), tc("party", "Customer"), tc("issue", "Issue")], rows: attention }] : []),
    ],
  };
}

/* ------------------------------------------------------------------ GSTR-3B preparation */

export async function gstr3bReport(q: URLSearchParams): Promise<Report> {
  const p = parsePeriod(q);
  const [items, ledger] = await Promise.all([outwardSupplies(p.from, p.to), loadLedger(p.from, p.to, ["OUTPUT", "INPUT"])]);
  const pick = (types: string[]) => { const x = items.filter((s) => types.includes(s.type)); return { taxable: sum(x.map((s) => s.taxable)), igst: sum(x.map((s) => s.igst)), cgst: sum(x.map((s) => s.cgst)), sgst: sum(x.map((s) => s.sgst)) }; };
  const a = pick(["TAXABLE"]), b = pick(["ZERO_RATED"]), c = pick(["NIL_RATED", "EXEMPT"]);
  const t = gstTotals(ledger);
  const itc = utiliseItc(t.output, t.input);
  const row = (item: string, g: { taxable: Decimal; igst: Decimal; cgst: Decimal; sgst: Decimal }): ReportRow => ({ item, taxable: money(g.taxable), igst: money(g.igst), cgst: money(g.cgst), sgst: money(g.sgst) });
  const zero = { taxable: new Decimal(0), igst: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0) };
  const heads = [["IGST", "igst"], ["CGST", "cgst"], ["SGST", "sgst"]] as const;
  return {
    id: "gstr3b", title: "GSTR-3B preparation", subtitle: p.period,
    note: `3.1(d) inward supplies on reverse charge, ITC reversals and interest / late fee are not tracked and are shown as zero. Tax amounts in 6.1 come from the tax ledger. ${GST_NOTE}`,
    sections: [
      {
        title: "3.1 Outward supplies and inward supplies liable to reverse charge", columns: [tc("item", "Nature of supplies"), mc("taxable", "Taxable value"), mc("igst", "Integrated tax"), mc("cgst", "Central tax"), mc("sgst", "State / UT tax")],
        rows: [row("(a) Outward taxable supplies (other than zero-rated, nil-rated and exempt)", a), row("(b) Outward taxable supplies (zero-rated)", b), row("(c) Other outward supplies (nil-rated, exempt)", c), row("(d) Inward supplies (liable to reverse charge)", zero)],
        totals: row("Total", { taxable: sum([a.taxable, b.taxable, c.taxable]), igst: sum([a.igst, b.igst, c.igst]), cgst: sum([a.cgst, b.cgst, c.cgst]), sgst: sum([a.sgst, b.sgst, c.sgst]) }),
      },
      {
        title: "4 Eligible ITC", columns: [tc("item", "Details"), mc("igst", "Integrated tax"), mc("cgst", "Central tax"), mc("sgst", "State / UT tax")],
        rows: [{ item: "(A) ITC available: all other ITC", igst: money(t.input.igst), cgst: money(t.input.cgst), sgst: money(t.input.sgst) }, { item: "(B) ITC reversed", igst: 0, cgst: 0, sgst: 0 }],
        totals: { item: "(C) Net ITC available (A - B)", igst: money(t.input.igst), cgst: money(t.input.cgst), sgst: money(t.input.sgst) },
      },
      {
        title: "6.1 Payment of tax", columns: [tc("head", "Tax head"), mc("payable", "Tax payable"), mc("igst", "Paid through IGST credit"), mc("cgst", "Paid through CGST credit"), mc("sgst", "Paid through SGST credit"), mc("cash", "Paid in cash")],
        rows: heads.map(([label, k]) => ({ head: label, payable: money(t.output[k]), igst: money(itc.paid[k].igst), cgst: money(itc.paid[k].cgst), sgst: money(itc.paid[k].sgst), cash: money(itc.paid[k].cash) })),
        totals: { head: "Total", payable: money(t.outputTotal), igst: money(sum(heads.map(([, k]) => itc.paid[k].igst))), cgst: money(sum(heads.map(([, k]) => itc.paid[k].cgst))), sgst: money(sum(heads.map(([, k]) => itc.paid[k].sgst))), cash: money(itc.cashTotal) },
      },
      { title: "Credit left to carry forward", columns: [tc("head", "Credit"), mc("amount", "Remaining")], rows: heads.map(([label, k]) => ({ head: label, amount: money(itc.remainingCredit[k]) })) },
    ],
  };
}

/* ------------------------------------------------------------------ TDS tracking */

export async function tdsReport(q: URLSearchParams): Promise<Report> {
  const r = parseRange(q);
  const rows = await loadLedger(r.from, r.to, ["TDS_DEDUCTED", "TDS_RECEIVABLE"]);
  const ded = rows.filter((x) => x.kind === "TDS_DEDUCTED"), rec = rows.filter((x) => x.kind === "TDS_RECEIVABLE");
  const detail = (list: typeof rows) => {
    const m = new Map<string, { section: string; party: string; base: Decimal; tds: Decimal; n: number }>();
    for (const x of list) {
      const k = `${x.section}|${x.partyName}`;
      const g = m.get(k) ?? { section: x.section || "Not specified", party: x.partyName || "Not specified", base: new Decimal(0), tds: new Decimal(0), n: 0 };
      g.base = g.base.plus(x.taxable); g.tds = g.tds.plus(x.amount); g.n += 1; m.set(k, g);
    }
    return [...m.values()].sort((a, b) => a.section.localeCompare(b.section) || b.tds.comparedTo(a.tds));
  };
  const bySection = groupSum(ded, (x) => x.section || "Not specified", (x) => x.amount);
  const dd = detail(ded), rr = detail(rec);
  const cols = [tc("section", "Section"), tc("party", "Party"), mc("base", "Payment / base value"), mc("tds", "TDS"), nc("n", "Entries")];
  const toRow = (g: (typeof dd)[number]): ReportRow => ({ section: g.section, party: g.party, base: money(g.base), tds: money(g.tds), n: g.n });
  const tot = (g: typeof dd): ReportRow => ({ section: "Total", base: money(sum(g.map((x) => x.base))), tds: money(sum(g.map((x) => x.tds))), n: g.reduce((a, x) => a + x.n, 0) });
  return {
    id: "tds", title: "TDS tracking", subtitle: rangeLabel(r),
    note: "TDS deducted is booked when a bill with a TDS section is approved. TDS receivable is tax deducted by customers on payments to us. Voided documents are excluded.",
    sections: [
      { title: "TDS deducted: summary by section", columns: [tc("section", "Section"), mc("tds", "TDS deducted")], rows: bySection.map((s) => ({ section: s.name, tds: money(s.value) })), totals: { section: "Total", tds: money(sum(bySection.map((s) => s.value))) } },
      { title: "TDS deducted: by section and party", columns: cols, rows: dd.map(toRow), totals: tot(dd) },
      { title: "TDS receivable: by party", columns: cols, rows: rr.map(toRow), totals: tot(rr) },
    ],
  };
}
