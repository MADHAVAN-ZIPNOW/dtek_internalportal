"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, CheckCircle2, ChevronLeft, ChevronRight, Clock, MapPin, User, Users } from "lucide-react";
import { toast } from "sonner";
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { api } from "@/lib/client";
import { cn, fmtDate } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, Drawer, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui";

export type EventItem = {
  id: string; title: string; description: string; startsAt: string; endsAt: string; location: string; optional: boolean; capacity: number;
  registrations: number; registered: boolean; full: boolean; createdBy: string | null;
};
const time = (d: string) => format(new Date(d), "hh:mm a");

export function Events() {
  const qc = useQueryClient();
  const [month, setMonth] = React.useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = React.useState<string | null>(null);
  const key = format(month, "yyyy-MM");
  const cal = useQuery({ queryKey: ["events-month", key], queryFn: () => api.get<{ items: EventItem[] }>(`/api/events?month=${key}`), placeholderData: (p) => p });
  const up = useQuery({ queryKey: ["events-upcoming"], queryFn: () => api.get<{ items: EventItem[] }>("/api/events?upcoming=1&limit=20") });
  const all = React.useMemo(() => { const m = new Map<string, EventItem>(); [...(cal.data?.items ?? []), ...(up.data?.items ?? [])].forEach((e) => m.set(e.id, e)); return m; }, [cal.data, up.data]);
  const days = eachDayOfInterval({ start: startOfWeek(month, { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["events-month"] }); qc.invalidateQueries({ queryKey: ["events-upcoming"] }); };
  const ev = selected ? all.get(selected) ?? null : null;

  return (
    <>
      <PageHeader title="Events" subtitle="Company events, town halls and socials. Register for the optional ones." />
      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-ink" aria-live="polite">{format(month, "MMMM yyyy")}</h2>
            <div className="flex gap-1">
              <Button variant="secondary" size="icon" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
              <Button variant="secondary" size="sm" onClick={() => setMonth(startOfMonth(new Date()))}>Today</Button>
              <Button variant="secondary" size="icon" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
          {cal.error ? <ErrorState message={(cal.error as Error).message} onRetry={() => cal.refetch()} /> : (
            <div role="grid" aria-label="Events calendar" className="grid grid-cols-7 overflow-hidden rounded-xl border border-line text-xs">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} role="columnheader" className="border-b border-line bg-surface2/60 py-2 text-center font-medium text-muted">{d}</div>)}
              {days.map((d) => {
                const evs = (cal.data?.items ?? []).filter((e) => isSameDay(new Date(e.startsAt), d));
                const today = isSameDay(d, new Date());
                return (
                  <div key={d.toISOString()} role="gridcell" className={cn("min-h-[84px] border-b border-r border-line p-1.5 sm:min-h-[96px]", !isSameMonth(d, month) && "bg-surface2/40 text-muted/60")}>
                    <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full text-xs", today && "bg-brand font-semibold text-white dark:text-[#0b0e17]")}>{format(d, "d")}</span>
                    <div className="mt-1 space-y-1">
                      {cal.isLoading ? null : evs.slice(0, 2).map((e) => (
                        <button key={e.id} onClick={() => setSelected(e.id)} className={cn("block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium", e.optional ? "bg-brand-soft text-brand" : "bg-amber-500/15 text-warn")}>{e.title}</button>
                      ))}
                      {evs.length > 2 && <button onClick={() => setSelected(evs[2]!.id)} className="px-1 text-[11px] text-muted hover:text-ink">+{evs.length - 2} more</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="mt-3 flex gap-4 text-xs text-muted"><span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded bg-brand-soft ring-1 ring-brand/40" />Optional</span><span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded bg-amber-500/30" />Mandatory</span></div>
        </Card>

        <Card>
          <CardHeader title="Upcoming events" subtitle="Next on the company calendar" />
          <div className="p-3">
            {up.isLoading ? <div className="space-y-3 p-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
              : up.error ? <ErrorState message={(up.error as Error).message} onRetry={() => up.refetch()} />
              : !up.data?.items.length ? <EmptyState icon={<CalendarCheck className="h-6 w-6" />} title="No upcoming events" text="Check back soon." />
              : <ul className="space-y-1">{up.data.items.map((e) => (
                <li key={e.id}>
                  <button onClick={() => setSelected(e.id)} className="flex w-full items-start gap-3 rounded-xl p-2.5 text-left hover:bg-surface2">
                    <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-soft text-brand"><span className="text-[10px] font-semibold uppercase">{format(new Date(e.startsAt), "MMM")}</span><span className="text-base font-semibold leading-none">{format(new Date(e.startsAt), "d")}</span></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{e.title}</span>
                      <span className="block text-xs text-muted">{time(e.startsAt)}{e.location ? ` · ${e.location}` : ""}{e.createdBy ? ` · by ${e.createdBy}` : ""}</span>
                      <span className="mt-1 flex flex-wrap gap-1.5">{e.optional ? (e.registered ? <Badge tone="green">You&apos;re going</Badge> : e.full ? <Badge tone="red">Full</Badge> : <Badge>Optional</Badge>) : <Badge tone="amber">Mandatory</Badge>}</span>
                    </span>
                  </button>
                </li>))}</ul>}
          </div>
        </Card>
      </div>
      <EventDrawer ev={ev} onClose={() => setSelected(null)} onChanged={refresh} />
    </>
  );
}

function EventDrawer({ ev, onClose, onChanged }: { ev: EventItem | null; onClose: () => void; onChanged: () => void }) {
  const toggle = useMutation({
    mutationFn: (join: boolean) => (join ? api.post<EventItem>(`/api/events/${ev!.id}/register`) : api.del<EventItem>(`/api/events/${ev!.id}/register`)),
    onSuccess: (_d, join) => { toast.success(join ? "You are registered" : "Registration cancelled"); onChanged(); },
    onError: (e) => { toast.error(e.message); onChanged(); },
  });
  if (!ev) return null;
  const over = new Date(ev.endsAt) < new Date();
  return (
    <Drawer open onClose={onClose} title={ev.title}
      footer={ev.optional && !over ? (ev.registered ? <Button variant="secondary" loading={toggle.isPending} onClick={() => toggle.mutate(false)}>Cancel registration</Button> : <Button loading={toggle.isPending} disabled={ev.full} onClick={() => toggle.mutate(true)}>{ev.full ? "Event is full" : "Register"}</Button>) : undefined}>
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          {ev.optional ? <Badge tone="brand">Optional</Badge> : <Badge tone="amber">Mandatory</Badge>}
          {ev.registered && <Badge tone="green"><CheckCircle2 className="h-3 w-3" />You&apos;re going</Badge>}
          {over && <Badge>Finished</Badge>}
        </div>
        <dl className="space-y-3 text-sm">
          <div className="flex gap-3"><Clock className="mt-0.5 h-4 w-4 text-muted" aria-hidden /><div><dt className="sr-only">When</dt><dd className="text-ink">{fmtDate(ev.startsAt, "EEEE, dd MMM yyyy")}<br /><span className="text-muted">{time(ev.startsAt)} to {time(ev.endsAt)}</span></dd></div></div>
          {ev.location && <div className="flex gap-3"><MapPin className="mt-0.5 h-4 w-4 text-muted" aria-hidden /><div><dt className="sr-only">Where</dt><dd className="text-ink">{ev.location}</dd></div></div>}
          {ev.optional && <div className="flex gap-3"><Users className="mt-0.5 h-4 w-4 text-muted" aria-hidden /><div><dt className="sr-only">Attendance</dt><dd className="text-ink">{ev.registrations} registered{ev.capacity > 0 ? ` of ${ev.capacity} places` : ""}</dd></div></div>}
        </dl>
        {ev.optional && ev.capacity > 0 && <div className="h-2 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-label="Places taken" aria-valuenow={ev.registrations} aria-valuemin={0} aria-valuemax={ev.capacity}><div className={cn("h-full rounded-full", ev.full ? "bg-bad" : "bg-brand")} style={{ width: `${Math.min(100, (ev.registrations / ev.capacity) * 100)}%` }} /></div>}
        <p className="flex items-center gap-2 text-sm text-muted"><User className="h-4 w-4" aria-hidden />Created by <b className="text-ink">{ev.createdBy ?? "HR"}</b></p>
        {ev.description && <p className="whitespace-pre-line text-sm leading-relaxed text-ink/90">{ev.description}</p>}
        {!ev.optional && <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-warn">This event is mandatory for everyone, so there is no registration. Please add it to your calendar.</p>}
      </div>
    </Drawer>
  );
}
