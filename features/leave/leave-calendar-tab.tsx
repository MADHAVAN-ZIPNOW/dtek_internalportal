"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarOff, ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Card, EmptyState, ErrorState, Select, Skeleton } from "@/components/ui";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

type Entry = { type: string; code: string; color: string; status: "APPROVED" | "PENDING"; from: string; to: string; half: boolean };
type Data = { month: string; days: string[]; today: string; canSeePending: boolean; departments: string[]; people: { id: string; name: string; department: string; entries: Entry[] }[] };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["S", "M", "T", "W", "T", "F", "S"];
const shift = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number) as [number, number]; const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const fmt = (k: string) => new Date(`${k}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const dow = (k: string) => new Date(`${k}T00:00:00Z`).getUTCDay();

/** Everyone's leave and work from home on one month grid: a row per person, a column per day. Solid = approved, striped = still pending. */
export function LeaveCalendarTab() {
  const [month, setMonth] = React.useState<string | null>(null);
  const [dept, setDept] = React.useState("");
  const q = useQuery({ queryKey: ["leave-calendar", month], queryFn: () => api.get<Data>(`/api/leave/calendar${month ? `?month=${month}` : ""}`), placeholderData: (p) => p });
  const d = q.data;
  const cur = month ?? d?.month ?? "";
  const people = (d?.people ?? []).filter((p) => !dept || p.department === dept);
  const types = new Map<string, string>();
  people.forEach((p) => p.entries.forEach((e) => types.set(e.type, e.color)));
  const [y, mo] = cur ? (cur.split("-").map(Number) as [number, number]) : [0, 1];

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
        <div>
          <h2 className="text-[15px] font-semibold">{cur ? `${MONTHS[mo - 1]} ${y}` : "Who is on leave"}</h2>
          <p className="text-xs text-muted">{d?.canSeePending ? "Approved leave is solid. Requests waiting for a decision are striped." : "Approved leave and work from home across the company."}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {d && d.departments.length > 1 && (
            <Select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} className="w-auto min-w-[160px]">
              <option value="">All departments</option>{d.departments.map((x) => <option key={x} value={x}>{x}</option>)}
            </Select>
          )}
          <Button variant="secondary" size="icon" aria-label="Previous month" onClick={() => setMonth(shift(cur, -1))} disabled={!cur}><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="secondary" size="sm" onClick={() => setMonth(null)} disabled={month === null}>Today</Button>
          <Button variant="secondary" size="icon" aria-label="Next month" onClick={() => setMonth(shift(cur, 1))} disabled={!cur}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>

      {q.isError ? <ErrorState message={q.error instanceof Error ? q.error.message : "Could not load the leave calendar."} onRetry={() => q.refetch()} />
        : !d ? <div className="p-5"><Skeleton className="h-64 rounded-xl" /></div>
        : people.length === 0 ? <EmptyState icon={<CalendarOff className="h-6 w-6" />} title={`No one is on leave in ${MONTHS[mo - 1]}`} text="Approved leave and work from home will appear here as soon as it is set." />
        : (
          <div className={cn("p-5", q.isFetching && "opacity-70")}>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full border-collapse text-xs" aria-label={`Leave in ${MONTHS[mo - 1]} ${y}`}>
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 min-w-[170px] border-b border-line bg-surface2 px-3 py-2 text-left text-xs font-medium text-muted">Person</th>
                    {d.days.map((k) => {
                      const wk = dow(k) === 0 || dow(k) === 6;
                      return <th key={k} className={cn("min-w-[30px] border-b border-l border-line px-0 py-1.5 text-center font-medium", wk ? "bg-surface2 text-muted" : "bg-surface text-ink", k === d.today && "text-brand")}>
                        <span className="block">{Number(k.slice(8))}</span><span className="block text-[10px] font-normal text-muted">{WD[dow(k)]}</span></th>;
                    })}
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => (
                    <tr key={p.id}>
                      <th scope="row" className="sticky left-0 z-10 border-b border-line bg-surface px-3 py-2 text-left font-medium"><span className="block truncate text-sm">{p.name}</span>{p.department && <span className="block truncate text-[11px] font-normal text-muted">{p.department}</span>}</th>
                      {d.days.map((k) => {
                        const e = p.entries.find((x) => k >= x.from && k <= x.to);
                        const wk = dow(k) === 0 || dow(k) === 6;
                        const label = e ? `${p.name}: ${e.type}${e.half ? " (half day)" : ""}, ${e.status === "PENDING" ? "waiting for approval, " : ""}${fmt(e.from)}${e.to !== e.from ? ` to ${fmt(e.to)}` : ""}` : undefined;
                        return (
                          <td key={k} title={label} aria-label={label} className={cn("h-10 border-b border-l border-line p-0", wk && !e && "bg-surface2", k === d.today && !e && "bg-brand-soft")}>
                            {e && <div className="h-full w-full" style={e.status === "APPROVED" ? { background: e.color } : { backgroundImage: `repeating-linear-gradient(45deg, ${e.color} 0 5px, ${e.color}55 5px 10px)` }}>{e.half && <span className="block h-1/2 w-full bg-white/50" aria-hidden />}</div>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted" aria-label="Legend">
              {[...types].map(([name, color]) => <li key={name} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: color }} aria-hidden />{name}</li>)}
              {d.canSeePending && <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-ink/50" style={{ backgroundImage: "repeating-linear-gradient(45deg,#64748b 0 3px,#64748b55 3px 6px)" }} aria-hidden />Waiting for approval</li>}
              <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-line bg-surface2" aria-hidden />Weekend</li>
            </ul>
          </div>
        )}
    </Card>
  );
}
