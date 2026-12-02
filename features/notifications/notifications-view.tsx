"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, CheckCheck, Mail } from "lucide-react";
import { isToday, isYesterday } from "date-fns";
import { Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, Tabs } from "@/components/ui";
import { api, qs } from "@/lib/client";
import { cn, fmtDate, timeAgo } from "@/lib/utils";

type Notif = { id: string; title: string; body: string; href: string; kind: string; read: boolean; createdAt: string };
type Prefs = { email: boolean; inApp: boolean; approvals: boolean; announcements: boolean };
type Tab = "all" | "unread" | "preferences";
const SIZE = 100;   // one screenful at a time is handled by the page strip (Previous / Next at the bottom), so the list loads in one go

const dayLabel = (iso: string) => (isToday(new Date(iso)) ? "Today" : isYesterday(new Date(iso)) ? "Yesterday" : fmtDate(iso, "EEEE, dd MMM yyyy"));

export function NotificationsView({ initialTab }: { initialTab: Tab }) {
  const [tab, setTab] = React.useState<Tab>(initialTab);
  const [page, setPage] = React.useState(1);
  const qc = useQueryClient();
  const router = useRouter();

  const list = useQuery({
    queryKey: ["notifications", "list", tab, page],
    enabled: tab !== "preferences",
    queryFn: () => api.get<{ items: Notif[]; unread: number; total: number }>(`/api/notifications${qs({ size: SIZE, page, unread: tab === "unread" })}`),
  });
  const unread = list.data?.unread;
  const refresh = () => qc.invalidateQueries({ queryKey: ["notifications"] });
  const markAll = useMutation({ mutationFn: () => api.post("/api/notifications/read-all"), onSuccess: () => { toast.success("All caught up."); refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const markOne = useMutation({ mutationFn: (id: string) => api.post(`/api/notifications/${id}/read`), onSuccess: refresh, onError: (e: Error) => toast.error(e.message) });

  const groups = React.useMemo(() => {
    const m = new Map<string, Notif[]>();
    for (const n of list.data?.items ?? []) { const k = dayLabel(n.createdAt); m.set(k, [...(m.get(k) ?? []), n]); }
    return [...m.entries()];
  }, [list.data]);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Notifications" subtitle="Approvals, announcements and updates that need your attention."
        actions={tab !== "preferences" && <Button variant="secondary" onClick={() => markAll.mutate()} loading={markAll.isPending} disabled={!unread}><CheckCheck className="h-4 w-4" />Mark all as read</Button>} />
      <Tabs tabs={[{ id: "all", label: "All" }, { id: "unread", label: "Unread", count: unread || undefined }, { id: "preferences", label: "Preferences" }]} value={tab} onChange={(t) => { setTab(t); setPage(1); }} />
      <div className="mt-5">
        {tab === "preferences" ? <Preferences /> : list.isLoading ? (
          <Card className="space-y-4 p-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</Card>
        ) : list.error ? (
          <Card><ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} /></Card>
        ) : !groups.length ? (
          <Card><EmptyState icon={<Bell className="h-6 w-6" />} title={tab === "unread" ? "You are all caught up" : "No notifications yet"} text={tab === "unread" ? "There is nothing new to read." : "When something needs your attention it will show up here."} /></Card>
        ) : (
          <div className="space-y-5">
            {groups.map(([day, items]) => (
              <section key={day} aria-label={day}>
                <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted">{day}</h2>
                <Card className="divide-y divide-line overflow-hidden">
                  {items.map((n) => (
                    <button key={n.id} className={cn("flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface2", !n.read && "bg-brand-soft/40")}
                      onClick={() => { if (!n.read) markOne.mutate(n.id); if (n.href) router.push(n.href); }}>
                      <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-brand")} role="img" aria-label={n.read ? "Read" : "Unread"} />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm", n.read ? "text-ink" : "font-semibold text-ink")}>{n.title}</span>
                        {n.body && <span className="mt-0.5 block text-sm text-muted">{n.body}</span>}
                      </span>
                      <span className="shrink-0 text-xs text-muted">{timeAgo(n.createdAt)}</span>
                    </button>
                  ))}
                </Card>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Toggle({ label, text, checked, onChange }: { label: string; text: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-3.5">
      <span><span className="block text-sm font-medium">{label}</span><span className="block text-sm text-muted">{text}</span></span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand", checked ? "bg-brand" : "bg-line")}>
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
      </span>
    </label>
  );
}

function Preferences() {
  const prefs = useQuery({ queryKey: ["notifications", "prefs"], queryFn: () => api.get<Prefs>("/api/notifications/preferences") });
  const [draft, setF] = React.useState<Prefs | null>(null);
  const f = draft ?? prefs.data ?? null;
  const save = useMutation({
    mutationFn: (p: Prefs) => api.put<Prefs>("/api/notifications/preferences", p),
    onSuccess: () => { toast.success("Preferences saved."); setF(null); prefs.refetch(); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (prefs.error) return <Card><ErrorState message={(prefs.error as Error).message} onRetry={() => prefs.refetch()} /></Card>;
  if (!f) return <Card className="space-y-4 p-5"><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></Card>;
  const dirty = JSON.stringify(f) !== JSON.stringify(prefs.data);
  return (
    <Card className="p-5">
      <div className="divide-y divide-line">
        <Toggle label="In-app notifications" text="Show notifications in the bell and on this page." checked={f.inApp} onChange={(v) => setF({ ...f, inApp: v })} />
        <Toggle label="Email notifications" text="Also send a copy to your work email." checked={f.email} onChange={(v) => setF({ ...f, email: v })} />
        <Toggle label="Approvals and request updates" text="Leave decisions, ticket and request status changes, items waiting for you." checked={f.approvals} onChange={(v) => setF({ ...f, approvals: v })} />
        <Toggle label="Announcements" text="Company news, policy updates and events." checked={f.announcements} onChange={(v) => setF({ ...f, announcements: v })} />
      </div>
      <div className="mt-4 flex items-start gap-2 rounded-xl bg-surface2 p-3 text-sm text-muted">
        <Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <p>Email delivery is a placeholder for now: messages are written to the server log until an email provider is connected. In-app notifications work fully.</p>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" disabled={!dirty} onClick={() => setF(prefs.data!)}>Reset</Button>
        <Button loading={save.isPending} disabled={!dirty} onClick={() => save.mutate(f)}>Save preferences</Button>
      </div>
    </Card>
  );
}
