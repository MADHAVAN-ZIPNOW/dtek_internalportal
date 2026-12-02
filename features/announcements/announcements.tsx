"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Megaphone, Paperclip, Pin, Search, Sparkles } from "lucide-react";
import { api, qs } from "@/lib/client";
import { cn, fmtDate, timeAgo } from "@/lib/utils";
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Skeleton } from "@/components/ui";
import { SafeText } from "@/features/documents/safe-text";

export type Announcement = {
  id: string; title: string; body: string; imageUrl: string; pinned: boolean; featured: boolean; publishAt: string; expiresAt: string | null;
  author: string; attachments: { name: string; url: string }[];
};
type Res = { items: Announcement[]; total: number; page: number; size: number };
const SIZE = 100;   // one screenful at a time is handled by the page strip (Previous / Next at the bottom), so the list loads in one go

export function Announcements() {
  const [search, setSearch] = React.useState("");
  const [q, setQ] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [open, setOpen] = React.useState<string | null>(null);
  React.useEffect(() => { const t = setTimeout(() => { setQ(search); setPage(1); }, 250); return () => clearTimeout(t); }, [search]);
  const list = useQuery({ queryKey: ["announcements", q, page], queryFn: () => api.get<Res>(`/api/announcements${qs({ q, page, size: SIZE })}`), placeholderData: (p) => p });
  const items = list.data?.items ?? [];
  const spotlight = page === 1 && !q ? items.filter((a) => a.pinned || a.featured).slice(0, 3) : [];
  const rest = items.filter((a) => !spotlight.includes(a));

  return (
    <>
      <PageHeader title="Announcements" subtitle="News and updates from across Nexora." />
      <div className="relative mb-5 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search announcements…" aria-label="Search announcements" className="pl-9" />
      </div>
      {list.isLoading ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Card key={i} className="space-y-2 p-5"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /></Card>)}</div>
      ) : list.error ? (
        <Card><ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} /></Card>
      ) : !items.length ? (
        <Card><EmptyState icon={<Megaphone className="h-6 w-6" />} title={q ? "No announcements match" : "No announcements right now"} text={q ? "Try different words." : "New announcements will show up here."} /></Card>
      ) : (
        <div className="space-y-6">
          {spotlight.length > 0 && (
            <section aria-label="Pinned and featured" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {spotlight.map((a) => (
                <Card key={a.id} className="group flex flex-col overflow-hidden">
                  {a.imageUrl ? <img src={a.imageUrl} alt="" className="h-40 w-full object-cover" loading="lazy" /> : <div className="flex h-24 items-center justify-center bg-gradient-to-br from-brand to-brand-strong text-white/90"><Megaphone className="h-8 w-8" /></div>}
                  <div className="flex flex-1 flex-col gap-2 p-5">
                    <div className="flex flex-wrap gap-1.5">{a.pinned && <Badge tone="brand"><Pin className="h-3 w-3" />Pinned</Badge>}{a.featured && <Badge tone="amber"><Sparkles className="h-3 w-3" />Featured</Badge>}</div>
                    <h3 className="font-semibold text-ink">{a.title}</h3>
                    <p className="line-clamp-3 text-sm text-muted">{a.body.replace(/[#*`]/g, "")}</p>
                    <p className="mt-auto pt-2 text-xs text-muted">{timeAgo(a.publishAt)} · {a.author}</p>
                    <Button variant="soft" size="sm" className="self-start" onClick={() => { setOpen(a.id); requestAnimationFrame(() => document.getElementById(`ann-${a.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })); }}>Read more</Button>
                  </div>
                </Card>
              ))}
            </section>
          )}
          <ul className="space-y-3">
            {(spotlight.length ? items : rest).map((a) => <Item key={a.id} a={a} open={open === a.id} onToggle={() => setOpen(open === a.id ? null : a.id)} />)}
          </ul>
        </div>
      )}
    </>
  );
}

function Item({ a, open, onToggle }: { a: Announcement; open: boolean; onToggle: () => void }) {
  return (
    <li id={`ann-${a.id}`}>
      <Card className="overflow-hidden">
        <button onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-4 p-5 text-left">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"><Megaphone className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-ink">{a.title}</span>{a.pinned && <Badge tone="brand"><Pin className="h-3 w-3" />Pinned</Badge>}{a.featured && <Badge tone="amber">Featured</Badge>}</span>
            <span className="mt-0.5 block text-xs text-muted">{fmtDate(a.publishAt)} · {a.author}{a.expiresAt ? ` · until ${fmtDate(a.expiresAt)}` : ""}</span>
            {!open && <span className="mt-1.5 line-clamp-2 block text-sm text-muted">{a.body.replace(/[#*`]/g, "")}</span>}
          </span>
          <ChevronDown className={cn("mt-1 h-5 w-5 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden />
        </button>
        {open && (
          <div className="space-y-4 border-t border-line px-5 pb-5 pt-4">
            {a.imageUrl && <img src={a.imageUrl} alt="" className="max-h-80 w-full rounded-xl object-cover" loading="lazy" />}
            <SafeText text={a.body} />
            {a.attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">{a.attachments.map((f) => <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm text-ink hover:bg-surface2"><Paperclip className="h-4 w-4 text-muted" />{f.name}</a>)}</div>
            )}
          </div>
        )}
      </Card>
    </li>
  );
}
