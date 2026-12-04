"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, Select } from "@/components/ui";
import { api, qs } from "@/lib/client";
import { cn, fmtDate } from "@/lib/utils";
import { fyOf } from "@/lib/finance/india";
import { REPORT_LIST, type Report, type ReportColumn, type ReportSection } from "@/lib/finance/reports-math";
import { ExportButtons, FIN, TabEmpty, TabError, TabLoading, errText, rupee } from "./shared";

/* ---------------------------------------------------------------- filters shared with the GST tab */

/** Last four financial years, newest first: ["2026-27", "2025-26", ...]. */
export function fyOptions() {
  const start = Number(fyOf(new Date()).slice(0, 4));
  return Array.from({ length: 4 }, (_, i) => `${start - i}-${String((start - i + 1) % 100).padStart(2, "0")}`);
}
export const currentPeriod = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

export function FySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Financial year">
      <Select value={value} onChange={(e) => onChange(e.target.value)}>{fyOptions().map((f) => <option key={f} value={f}>FY {f}</option>)}</Select>
    </Field>
  );
}
export function PeriodPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Month (GST return period)" hint="Format YYYY-MM">
      <Input type="month" value={value} max={currentPeriod()} onChange={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && onChange(e.target.value)} />
    </Field>
  );
}

/* ---------------------------------------------------------------- the tables of one report */

function fmt(c: ReportColumn, v: string | number | null | undefined): React.ReactNode {
  if (v === null || v === undefined || v === "") return "";
  if (c.kind === "money" && typeof v === "number") return <span className={cn("tabular-nums", v < 0 && "text-bad")}>{rupee(v)}</span>;
  if (c.kind === "number" && typeof v === "number") return <span className="tabular-nums">{v.toLocaleString("en-IN")}</span>;
  if (c.kind === "date" && typeof v === "string") return fmtDate(v);
  return String(v);
}
const right = (c: ReportColumn) => c.kind === "money" || c.kind === "number";

function SectionTable({ s, fallbackTitle }: { s: ReportSection; fallbackTitle: string }) {
  const title = s.title ?? fallbackTitle;
  return (
    <Card>
      <CardHeader title={title} />
      <div className="overflow-x-auto p-2 pt-3">
        <table className="w-full min-w-[480px] text-sm">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              {s.columns.map((c) => <th key={c.key} scope="col" className={cn("px-3 py-2 font-medium", right(c) && "text-right")}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {s.rows.length === 0 && <tr><td colSpan={s.columns.length} className="px-3 py-6 text-center text-muted">No data for this period.</td></tr>}
            {s.rows.map((row, i) => (
              <tr key={i} className="border-b border-line/60 last:border-0">
                {s.columns.map((c, ci) => <td key={c.key} className={cn("px-3 py-2", right(c) && "text-right", ci === 0 && "font-medium text-ink")}>{fmt(c, row[c.key])}</td>)}
              </tr>
            ))}
          </tbody>
          {s.totals && (
            <tfoot>
              <tr className="border-t border-line font-semibold">
                {s.columns.map((c) => <td key={c.key} className={cn("px-3 py-2.5", right(c) && "text-right")}>{fmt(c, s.totals![c.key])}</td>)}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  );
}

export function ReportTables({ report }: { report: Report }) {
  return (
    <div className="space-y-5">
      {report.note && <p role="note" className="rounded-xl border border-line bg-surface2/60 px-4 py-3 text-xs text-muted">{report.note}</p>}
      {report.sections.map((s, i) => <SectionTable key={i} s={s} fallbackTitle={report.title} />)}
    </div>
  );
}

/** Fetches one report and shows it with export buttons. Used by the Reports tab and every GST sub-tab. */
export function ReportPanel({ url, params, exportId, json }: { url: string; params: Record<string, string | undefined>; exportId: string; json?: boolean }) {
  const q = useQuery({ queryKey: [url, params], queryFn: () => api.get<Report>(`${url}${qs(params)}`) });
  if (q.isLoading) return <TabLoading cards={2} />;
  if (q.isError || !q.data) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  const r = q.data;
  const empty = r.sections.every((s) => s.rows.length === 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold text-ink">{r.title}</h2>{r.subtitle && <p className="text-sm text-muted">{r.subtitle}</p>}</div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ExportButtons report={exportId} params={params} />
          {json && (
            <a href={`${FIN}/export${qs({ report: exportId, format: "json", ...params })}`} download>
              <Button variant="secondary" size="sm" type="button"><Download className="h-3.5 w-3.5" aria-hidden />JSON</Button>
            </a>
          )}
        </div>
      </div>
      {empty ? <TabEmpty title="Nothing to report for this period" text="There are no matching invoices, bills, claims or ledger entries. Try another period." /> : <ReportTables report={r} />}
    </div>
  );
}

/* ---------------------------------------------------------------- the Reports tab */

export function Reports() {
  const [id, setId] = React.useState(REPORT_LIST[0]!.id);
  const [fy, setFy] = React.useState(fyOf(new Date()));
  const [custom, setCustom] = React.useState(false);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [period, setPeriod] = React.useState(currentPeriod());
  const meta = REPORT_LIST.find((r) => r.id === id)!;

  const params: Record<string, string | undefined> =
    meta.filter === "period" ? { period }
    : meta.filter === "range" ? (custom && from && to ? { from, to } : { fy })
    : {};
  const badRange = meta.filter === "range" && custom && from && to && from > to;

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <Field label="Report" hint={meta.description}>
              <Select value={id} onChange={(e) => setId(e.target.value)}>
                {(["Financial", "GST"] as const).map((g) => <optgroup key={g} label={g === "GST" ? "GST and tax" : "Financial"}>{REPORT_LIST.filter((r) => r.group === g).map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</optgroup>)}
              </Select>
            </Field>
          </div>
          {meta.filter === "period" && <PeriodPicker value={period} onChange={setPeriod} />}
          {meta.filter === "range" && (
            <>
              <FySelect value={fy} onChange={(v) => { setFy(v); setCustom(false); }} />
              <div className="flex items-end"><Button variant="secondary" size="md" onClick={() => setCustom((c) => !c)} aria-pressed={custom}>{custom ? "Use financial year" : "Custom dates"}</Button></div>
              {custom && (
                <>
                  <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
                  <Field label="To" error={badRange ? "The start date is after the end date." : undefined}><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
                </>
              )}
            </>
          )}
          {meta.filter === "today" && <p className="self-end pb-2 text-sm text-muted">Shows the position as at today.</p>}
        </div>
      </Card>
      {badRange ? null : <ReportPanel key={id} url={`${FIN}/reports/${id}`} params={params} exportId={id} json={id === "gstr1" || id === "gstr3b"} />}
    </div>
  );
}
