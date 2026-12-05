"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, LayoutGrid, List } from "lucide-react";
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from "@/components/ui";

const Stat = ({ label, value, hint }: { label: string; value: number; hint: string }) => (
  <div className="rounded-xl border border-line bg-surface px-4 py-3"><p className="text-xs text-muted">{label}</p><p className="text-2xl font-semibold tracking-tight">{value}<span className="ml-1.5 text-xs font-normal text-muted">{hint}</span></p></div>
);
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { todayKey, monthKeys, fromKey } from "./dates";
import { type Holiday, fmtDay } from "./types";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function MonthGrid({ year, month, holidays, todayK }: { year: number; month: number; holidays: Map<string, Holiday[]>; todayK: string }) {
  const { days } = monthKeys(year, month);
  const lead = (fromKey(days[0]!).getUTCDay() + 6) % 7; // Monday first
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-ink">{MONTHS[month - 1]}</h3>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted" aria-hidden>{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1 text-center text-xs">
        {Array.from({ length: lead }).map((_, i) => <span key={"b" + i} />)}
        {days.map((k) => {
          const hs = holidays.get(k);
          const wk = [0, 6].includes(fromKey(k).getUTCDay());
          const fixed = hs?.some((h) => !h.optional);
          return (
            <span key={k} title={hs?.map((h) => h.name + (h.optional ? " (optional)" : "")).join(", ")}
              className={cn("flex h-7 items-center justify-center rounded-md", fixed ? "bg-brand font-semibold text-white dark:text-[#0b0e17]" : hs ? "bg-amber-500/20 font-semibold text-warn" : wk ? "text-muted/60" : "text-ink", k === todayK && "ring-2 ring-brand/60")}>
              {Number(k.slice(8))}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function HolidaysTab() {
  const [year, setYear] = React.useState(Number(todayKey().slice(0, 4)));
  const [view, setView] = React.useState<"list" | "calendar">("list");
  const q = useQuery({ queryKey: ["holidays", year], queryFn: () => api.get<{ items: Holiday[] }>(`/api/holidays?year=${year}`) });
  const t = todayKey();
  const map = React.useMemo(() => { const m = new Map<string, Holiday[]>(); (q.data?.items ?? []).forEach((h) => m.set(h.date, [...(m.get(h.date) ?? []), h])); return m; }, [q.data]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button variant="secondary" size="icon" aria-label="Previous year" onClick={() => setYear(year - 1)}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="w-16 text-center text-base font-semibold" aria-live="polite">{year}</span>
          <Button variant="secondary" size="icon" aria-label="Next year" onClick={() => setYear(year + 1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-3 text-xs text-muted sm:flex"><span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-brand" aria-hidden />Company holiday</span><span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-amber-500/40" aria-hidden />Optional</span></span>
          <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label="View">
            {([["list", List, "List"], ["calendar", LayoutGrid, "Calendar"]] as const).map(([v, Icon, l]) => (
              <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm", view === v ? "bg-brand-soft text-brand" : "text-muted hover:text-ink")}><Icon className="h-4 w-4" aria-hidden />{l}</button>
            ))}
          </div>
        </div>
      </div>

      {q.data && (
        <div className="grid gap-3 sm:grid-cols-3" aria-label={`Holiday days in ${year}`}>
          <Stat label={`Company holidays in ${year}`} value={q.data.items.filter((h) => !h.optional).length} hint="days off for everyone" />
          <Stat label="Optional holidays" value={q.data.items.filter((h) => h.optional).length} hint="you choose" />
          <Stat label="Still to come" value={q.data.items.filter((h) => !h.optional && h.date >= t).length} hint="company holidays left" />
        </div>
      )}

      {q.isLoading ? <Card className="space-y-3 p-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</Card>
        : q.isError ? <Card><ErrorState message="Could not load the holiday calendar." onRetry={() => q.refetch()} /></Card>
        : view === "calendar" ? (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {MONTHS.map((_, i) => <Card key={i} className="p-4"><MonthGrid year={year} month={i + 1} holidays={map} todayK={t} /></Card>)}
          </div>
        ) : q.data!.items.length === 0 ? <Card><EmptyState icon={<CalendarDays className="h-6 w-6" />} title={`No holidays listed for ${year}`} text="HR has not published the calendar for this year yet." /></Card>
        : (
          <Card>
            <ul className="divide-y divide-line">
              {q.data!.items.map((h) => {
                const past = h.date < t;
                return (
                  <li key={h.id} className={cn("flex flex-wrap items-center gap-4 px-5 py-3.5", past && "opacity-60")}>
                    <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-soft text-brand"><span className="text-[10px] font-semibold uppercase leading-none">{MONTHS[Number(h.date.slice(5, 7)) - 1]!.slice(0, 3)}</span><span className="text-lg font-semibold leading-tight">{Number(h.date.slice(8))}</span></div>
                    <div className="min-w-0 flex-1"><p className="font-medium text-ink">{h.name}</p><p className="text-sm text-muted">{fmtDay(h.date, { weekday: "long" })}{h.location ? ` · ${h.location} only` : ""}</p></div>
                    {h.optional ? <Badge tone="amber">Optional</Badge> : <Badge tone="green">Company holiday</Badge>}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
    </div>
  );
}
