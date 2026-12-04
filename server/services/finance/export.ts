/** Report export: one place that turns any Finance report into CSV, Excel, PDF or JSON, and writes every export to the audit log. */
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { badRequest } from "@/lib/api";
import type { SessionUser } from "@/lib/session";
import { toCsv } from "@/lib/utils";
import { inr } from "@/lib/finance/money";
import { csvSafe, REPORT_IDS, type Report, type ReportColumn, type ReportRow, type ReportSection } from "@/lib/finance/reports-math";
import { finAudit } from "./core";
import { htmlToPdf } from "./pdf";
import { gstLedgerReport, gstr1Report, gstr3bReport, hsnSummaryReport, tdsReport } from "./gst";
import { parseRange, runReport } from "./reports";

/** Any report by id, from the query string (period / from / to / fy). */
export async function buildReport(id: string, q: URLSearchParams): Promise<Report> {
  switch (id) {
    case "gst-ledger": return gstLedgerReport(q);
    case "hsn-summary": return hsnSummaryReport(q);
    case "gstr1": return gstr1Report(q);
    case "gstr3b": return gstr3bReport(q);
    case "tds": return tdsReport(q);
    default: return runReport(id, parseRange(q));
  }
}

const withTotals = (s: ReportSection): ReportRow[] => (s.totals ? [...s.rows, s.totals] : s.rows);

/* ------------------------------------------------------------------ CSV */

export function reportToCsv(r: Report): string {
  const blocks: string[] = [[csvSafe(r.title), csvSafe(r.subtitle ?? "")].map((c) => `"${c.replace(/"/g, '""')}"`).join(",")];
  for (const s of r.sections) {
    const rows = withTotals(s).map((row) => Object.fromEntries(s.columns.map((c) => [c.label, csvSafe(row[c.key] ?? "")])));
    const body = rows.length ? toCsv(rows) : s.columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(",");
    blocks.push((s.title ? `"${csvSafe(s.title).replace(/"/g, '""')}"\n` : "") + body);
  }
  if (r.note) blocks.push(`"${csvSafe(r.note).replace(/"/g, '""')}"`);
  return "﻿" + blocks.join("\n\n") + "\n";
}

/* ------------------------------------------------------------------ Excel */

/** Indian digit grouping (12,34,567.00) as an Excel number format. */
const INDIAN = "[>=10000000]##\\,##\\,##\\,##0.00;[>=100000]##\\,##\\,##0.00;##,##0.00";

function sheetName(title: string, used: Set<string>) {
  const base = (title || "Report").replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 28) || "Report";
  let n = base, i = 2;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 26)} ${i++}`;
  used.add(n.toLowerCase());
  return n;
}
function cellValue(c: ReportColumn, v: string | number | null | undefined): string | number | Date | null {
  if (v === null || v === undefined || v === "") return null;
  if ((c.kind === "money" || c.kind === "number") && typeof v === "number") return v;
  if (c.kind === "date" && typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return new Date(`${v.slice(0, 10)}T00:00:00`);
  return csvSafe(v);
}

export async function reportToXlsx(r: Report): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Finance";
  wb.created = new Date();
  const used = new Set<string>();
  const info = wb.addWorksheet(sheetName("Report", used));
  info.columns = [{ width: 18 }, { width: 100 }];
  info.addRows([["Report", r.title], ["Period", r.subtitle ?? ""], ["Generated", new Date().toLocaleString("en-IN")], ["Note", r.note ?? ""]]);
  info.getColumn(1).font = { bold: true };
  info.getCell("B4").alignment = { wrapText: true, vertical: "top" };

  for (const s of r.sections) {
    const ws = wb.addWorksheet(sheetName(s.title ?? r.title, used));
    ws.addRow(s.columns.map((c) => c.label));
    const head = ws.getRow(1);
    head.font = { bold: true };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF1F6" } };
    head.alignment = { vertical: "middle", wrapText: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    const widths = s.columns.map((c) => Math.max(10, c.label.length + 2));
    const all = withTotals(s);
    all.forEach((row, ri) => {
      const added = ws.addRow(s.columns.map((c) => cellValue(c, row[c.key])));
      s.columns.forEach((c, ci) => {
        const cell = added.getCell(ci + 1);
        if (c.kind === "money") { cell.numFmt = INDIAN; cell.alignment = { horizontal: "right" }; }
        else if (c.kind === "number") { cell.numFmt = "#,##0.##"; cell.alignment = { horizontal: "right" }; }
        else if (c.kind === "date") cell.numFmt = "dd-mmm-yyyy";
        widths[ci] = Math.min(48, Math.max(widths[ci]!, String(row[c.key] ?? "").length + 2));
      });
      if (s.totals && ri === all.length - 1) { added.font = { bold: true }; added.border = { top: { style: "thin" } }; }
    });
    ws.columns = s.columns.map((_, i) => ({ width: widths[i] }));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/* ------------------------------------------------------------------ PDF */

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const show = (c: ReportColumn, v: string | number | null | undefined) => (v === null || v === undefined ? "" : c.kind === "money" && typeof v === "number" ? inr(v, { symbol: false }) : c.kind === "number" && typeof v === "number" ? String(v) : esc(v));

export function reportToHtml(r: Report): string {
  const section = (s: ReportSection) => `
    ${s.title ? `<h2>${esc(s.title)}</h2>` : ""}
    <table><thead><tr>${s.columns.map((c) => `<th class="${c.kind === "money" || c.kind === "number" ? "r" : ""}">${esc(c.label)}</th>`).join("")}</tr></thead>
    <tbody>${s.rows.map((row) => `<tr>${s.columns.map((c) => `<td class="${c.kind === "money" || c.kind === "number" ? "r" : ""}">${show(c, row[c.key])}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${s.columns.length}" class="empty">No data for this period.</td></tr>`}</tbody>
    ${s.totals ? `<tfoot><tr>${s.columns.map((c) => `<td class="${c.kind === "money" || c.kind === "number" ? "r" : ""}">${show(c, s.totals![c.key])}</td>`).join("")}</tr></tfoot>` : ""}</table>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(r.title)}</title><style>
    *{box-sizing:border-box} body{font-family:Inter,Roboto,"Segoe UI",Arial,sans-serif;font-size:10.5px;color:#1f2937;margin:0}
    h1{font-size:20px;font-weight:300;margin:0 0 2px} .sub{color:#6b7280;margin:0 0 6px} .note{color:#6b7280;font-size:9.5px;margin:0 0 10px}
    h2{font-size:12px;font-weight:600;margin:16px 0 6px;break-after:avoid}
    table{width:100%;border-collapse:collapse} th{font-size:9px;font-weight:500;color:#6b7280;text-transform:uppercase;letter-spacing:.04em;text-align:left;border-bottom:1px solid #d1d5db;padding:5px 6px}
    td{padding:5px 6px;border-bottom:1px solid #eef0f3} tr{break-inside:avoid} thead{display:table-header-group}
    .r{text-align:right;font-variant-numeric:tabular-nums} tfoot td{font-weight:600;border-top:1px solid #9ca3af;border-bottom:0} .empty{color:#9ca3af;text-align:center;padding:14px}
  </style></head><body><h1>${esc(r.title)}</h1>${r.subtitle ? `<p class="sub">${esc(r.subtitle)}</p>` : ""}${r.note ? `<p class="note">${esc(r.note)}</p>` : ""}${r.sections.map(section).join("")}</body></html>`;
}

/* ------------------------------------------------------------------ the export endpoint */

const FORMATS = { csv: { ext: "csv", type: "text/csv; charset=utf-8" }, xlsx: { ext: "xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }, pdf: { ext: "pdf", type: "application/pdf" }, json: { ext: "json", type: "application/json; charset=utf-8" } } as const;

export async function runExport(user: SessionUser, q: URLSearchParams): Promise<Response> {
  const id = q.get("report") ?? "";
  const format = (q.get("format") ?? "csv") as keyof typeof FORMATS;
  if (!REPORT_IDS.includes(id)) throw badRequest("Unknown report.");
  if (!(format in FORMATS)) throw badRequest("Choose CSV, Excel, PDF or JSON.");
  const report = await buildReport(id, q);

  let body: Uint8Array;
  if (format === "csv") body = new TextEncoder().encode(reportToCsv(report));
  else if (format === "json") body = new TextEncoder().encode(JSON.stringify(report, null, 2));
  else if (format === "xlsx") body = new Uint8Array(await reportToXlsx(report));
  else body = new Uint8Array(await htmlToPdf(reportToHtml(report), { landscape: report.sections.some((s) => s.columns.length > 6), footerText: `${report.title}${report.subtitle ? ` · ${report.subtitle}` : ""} · generated ${new Date().toLocaleDateString("en-IN")}` }));

  const filters = Object.fromEntries(["period", "from", "to", "fy"].map((k) => [k, q.get(k)]).filter(([, v]) => v));
  await finAudit(db, user, "export", "Report", id, `${report.title} exported as ${format.toUpperCase()}${report.subtitle ? ` (${report.subtitle})` : ""}`, { after: { report: id, format, filters } });

  const name = `${id}${report.subtitle ? `_${report.subtitle.replace(/[^\w.-]+/g, "_")}` : ""}.${FORMATS[format].ext}`;
  return new Response(body as BodyInit, { headers: { "Content-Type": FORMATS[format].type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
