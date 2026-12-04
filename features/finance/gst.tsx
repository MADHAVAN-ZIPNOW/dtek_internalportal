"use client";
import * as React from "react";
import { ShieldAlert } from "lucide-react";
import { Card, Tabs } from "@/components/ui";
import { fyOf } from "@/lib/finance/india";
import { FIN } from "./shared";
import { FySelect, PeriodPicker, ReportPanel, currentPeriod } from "./reports";

const TABS = [
  { id: "ledger", label: "Ledger & ITC", export: "gst-ledger", scope: "period" },
  { id: "hsn-summary", label: "HSN summary", export: "hsn-summary", scope: "period" },
  { id: "gstr1", label: "GSTR-1", export: "gstr1", scope: "period" },
  { id: "gstr3b", label: "GSTR-3B", export: "gstr3b", scope: "period" },
  { id: "tds", label: "TDS", export: "tds", scope: "fy" },
] as const;
type Sub = (typeof TABS)[number]["id"];

/** GST and tax: ledger with ITC utilisation, HSN summary, GSTR-1 and GSTR-3B preparation, TDS tracking. Preparation aids only. */
export function GstTax() {
  const [sub, setSub] = React.useState<Sub>("ledger");
  const [period, setPeriod] = React.useState(currentPeriod());
  const [fy, setFy] = React.useState(fyOf(new Date()));
  const t = TABS.find((x) => x.id === sub)!;
  const params = t.scope === "period" ? { period } : { fy };
  return (
    <div className="space-y-5">
      <div role="note" className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
        <p><strong className="font-semibold">Preparation data only.</strong> Verify before filing on the GST portal.</p>
      </div>
      <Tabs tabs={TABS.map((x) => ({ id: x.id, label: x.label }))} value={sub} onChange={setSub} />
      <Card className="p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {t.scope === "period" ? <PeriodPicker value={period} onChange={setPeriod} /> : <FySelect value={fy} onChange={setFy} />}
        </div>
      </Card>
      <ReportPanel key={sub} url={`${FIN}/gst/${sub}`} params={params} exportId={t.export} json={sub === "gstr1" || sub === "gstr3b"} />
    </div>
  );
}
