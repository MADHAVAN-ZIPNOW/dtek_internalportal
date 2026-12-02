"use client";
import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BookOpen, Eye, Lightbulb, Search, ThumbsUp } from "lucide-react";
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Skeleton, label } from "@/components/ui";
import { api } from "@/lib/client";
import { cn, fmtDate } from "@/lib/utils";
import { errMsg } from "@/features/hr-requests/work-item";
import { IT_CATEGORIES, useDebounced, type KbItem } from "./shared";

/** Searchable knowledge base with category chips (employee view). */
export function KnowledgeBrowser({ onRaise }: { onRaise?: () => void }) {
  const [text, setText] = React.useState("");
  const [cat, setCat] = React.useState("");
  const q = useDebounced(text);
  const res = useQuery({ queryKey: ["/api/it/kb", q, cat], queryFn: () => api.get<{ items: KbItem[] }>(`/api/it/kb?q=${encodeURIComponent(q)}&category=${cat}`).then((r) => r.items) });
  return (
    <div className="space-y-5">
      <div className="relative max-w-xl">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search help articles, e.g. VPN, Wi-Fi, licence" aria-label="Search the knowledge base" className="h-11 pl-9" />
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        {[["", "All"], ...IT_CATEGORIES.map((c) => [c, label(c)])].map(([v, l]) => (
          <button key={v} onClick={() => setCat(v!)} aria-pressed={cat === v}
            className={cn("rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors", cat === v ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:text-ink")}>{l}</button>
        ))}
      </div>
      {res.isLoading && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div>}
      {res.isError && <Card><ErrorState message={errMsg(res.error)} onRetry={() => res.refetch()} /></Card>}
      {res.data && res.data.length === 0 && (
        <Card><EmptyState icon={<BookOpen className="h-6 w-6" />} title="No articles found" text="Try different keywords, or raise a ticket and our team will help." action={onRaise && <Button onClick={onRaise}>Raise a ticket</Button>} /></Card>
      )}
      {res.data && res.data.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {res.data.map((a) => (
            <li key={a.id}>
              <Link href={`/knowledge-base/${a.id}`} className="group block h-full rounded-2xl border border-line bg-surface p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-brand/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                <Badge tone="brand">{label(a.category)}</Badge>
                <h3 className="mt-3 font-semibold text-ink group-hover:text-brand">{a.title}</h3>
                <p className="mt-1 line-clamp-2 text-sm text-muted">{a.snippet}</p>
                <p className="mt-3 flex items-center gap-4 text-xs text-muted"><span className="flex items-center gap-1"><Eye className="h-3.5 w-3.5" aria-hidden />{a.views}</span><span className="flex items-center gap-1"><ThumbsUp className="h-3.5 w-3.5" aria-hidden />{a.helpful}</span></p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Suggestions shown under the subject field while raising a ticket. */
export function SubjectSuggestions({ subject }: { subject: string }) {
  const q = useDebounced(subject.trim(), 350);
  const res = useQuery({ queryKey: ["/api/it/kb", "suggest", q], enabled: q.length >= 4, queryFn: () => api.get<{ items: KbItem[] }>(`/api/it/kb?q=${encodeURIComponent(q)}&limit=3`).then((r) => r.items) });
  if (q.length < 4 || !res.data?.length) return null;
  return (
    <div className="rounded-xl border border-brand/30 bg-brand-soft p-3.5" role="region" aria-label="Suggested articles">
      <p className="mb-2 flex items-center gap-2 text-sm font-medium text-brand"><Lightbulb className="h-4 w-4" aria-hidden />These articles might solve it right away</p>
      <ul className="space-y-1.5">
        {res.data.map((a) => (
          <li key={a.id}><a href={`/knowledge-base/${a.id}`} target="_blank" rel="noopener noreferrer" className="block rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-surface/70"><span className="font-medium">{a.title}</span><span className="block line-clamp-1 text-xs text-muted">{a.snippet}</span></a></li>
        ))}
      </ul>
    </div>
  );
}

type Article = { id: string; title: string; body: string; category: string; views: number; helpful: number; updatedAt: string; related: { id: string; title: string }[] };

export function ArticleView({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["/api/it/kb", "article", id], queryFn: () => api.get<{ item: Article }>(`/api/it/kb/${id}`).then((r) => r.item), staleTime: Infinity, refetchOnMount: false });
  const [voted, setVoted] = React.useState(false);
  const [count, setCount] = React.useState<number | null>(null);
  React.useEffect(() => { try { setVoted(localStorage.getItem(`kb-helpful-${id}`) === "1"); } catch { /* storage unavailable */ } }, [id]);
  const vote = useMutation({
    mutationFn: () => api.post<{ helpful: number }>(`/api/it/kb/${id}/helpful`),
    onSuccess: (r) => { setCount(r.helpful); setVoted(true); try { localStorage.setItem(`kb-helpful-${id}`, "1"); } catch { /* ignore */ } toast.success("Thanks for the feedback"); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const a = q.data;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={a?.title ?? "Knowledge base"} crumbs={[{ label: "IT helpdesk", href: "/it-helpdesk?tab=kb" }, { label: "Knowledge base", href: "/it-helpdesk?tab=kb" }, { label: a?.title ?? "Article" }]} />
      {q.isLoading && <Card className="space-y-3 p-6"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-4" /><Skeleton className="h-4" /><Skeleton className="h-4 w-2/3" /></Card>}
      {q.isError && <Card><ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /></Card>}
      {a && (
        <>
          <Card className="p-6">
            <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-muted"><Badge tone="brand">{label(a.category)}</Badge><span>Updated {fmtDate(a.updatedAt)}</span><span className="flex items-center gap-1"><Eye className="h-3.5 w-3.5" aria-hidden />{a.views} views</span></div>
            <div className="space-y-3 text-[15px] leading-7 text-ink">{a.body.split(/\n+/).map((line, i) => <p key={i}>{line}</p>)}</div>
          </Card>
          <Card className="mt-5 flex flex-wrap items-center justify-between gap-3 p-5">
            <div><p className="font-medium">Was this article helpful?</p><p className="text-sm text-muted">{(count ?? a.helpful)} people found it helpful.</p></div>
            <div className="flex gap-2">
              <Button variant={voted ? "soft" : "secondary"} disabled={voted} loading={vote.isPending} onClick={() => vote.mutate()}><ThumbsUp className="h-4 w-4" aria-hidden />{voted ? "Thanks!" : "Yes, it helped"}</Button>
              <Link href={`/it-helpdesk?tab=raise&subject=${encodeURIComponent(a.title)}`} className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm font-medium hover:bg-surface2">Still need help</Link>
            </div>
          </Card>
          {a.related.length > 0 && (
            <div className="mt-6"><h2 className="mb-2 text-sm font-semibold">Related articles</h2>
              <ul className="space-y-1.5">{a.related.map((r) => <li key={r.id}><Link href={`/knowledge-base/${r.id}`} className="text-sm text-brand hover:underline">{r.title}</Link></li>)}</ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
