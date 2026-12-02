"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Card, EmptyState, ErrorState, Input, PageHeader, Skeleton } from "@/components/ui";
import { api, qs } from "@/lib/client";
import { cn } from "@/lib/utils";

type Group = { type: string; label: string; items: { id: string; title: string; subtitle?: string; href: string }[] };

export function SearchView({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const [text, setText] = React.useState(initialQuery);
  const [q, setQ] = React.useState(initialQuery.trim());
  const [type, setType] = React.useState("all");
  React.useEffect(() => {
    const t = setTimeout(() => { setQ(text.trim()); router.replace(text.trim() ? `/search${qs({ q: text.trim() })}` : "/search"); }, 300);
    return () => clearTimeout(t);
  }, [text, router]);

  const { data, isFetching, error, refetch } = useQuery({ queryKey: ["search-page", q], enabled: q.length >= 2, queryFn: () => api.get<{ groups: Group[] }>(`/api/search${qs({ q, per: 20 })}`) });
  const groups = data?.groups ?? [];
  const shown = type === "all" ? groups : groups.filter((g) => g.type === type);
  const total = groups.reduce((n, g) => n + g.items.length, 0);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Search" subtitle="People, documents, announcements, your tickets and requests, and FAQs." />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Search the portal…" aria-label="Search the portal" className="h-12 pl-10 text-base" />
      </div>
      {q.length >= 2 && groups.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by type">
          {[{ type: "all", label: "All", n: total }, ...groups.map((g) => ({ type: g.type, label: g.label, n: g.items.length }))].map((c) => (
            <button key={c.type} onClick={() => setType(c.type)} aria-pressed={type === c.type}
              className={cn("rounded-full border px-3 py-1 text-sm transition-colors", type === c.type ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:text-ink")}>{c.label} <span className="opacity-70">{c.n}</span></button>
          ))}
        </div>
      )}
      <div className="mt-5 space-y-5" aria-live="polite">
        {q.length < 2 ? <Card><EmptyState icon={<Search className="h-6 w-6" />} title="Start typing to search" text="Enter at least two characters." /></Card>
          : error ? <Card><ErrorState message={(error as Error).message} onRetry={() => refetch()} /></Card>
          : isFetching && !data ? <Card className="space-y-3 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</Card>
          : !shown.length ? <Card><EmptyState icon={<Search className="h-6 w-6" />} title={`No results for "${q}"`} text="Try a different spelling, or a shorter word. You only see tickets and requests you raised." /></Card>
          : shown.map((g) => (
            <section key={g.type} aria-label={g.label}>
              <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted">{g.label}</h2>
              <Card className="divide-y divide-line overflow-hidden">
                {g.items.map((i) => (
                  <Link key={i.id} href={i.href} className="block px-4 py-3 transition-colors hover:bg-surface2">
                    <span className="block text-sm font-medium text-ink">{i.title}</span>
                    {i.subtitle && <span className="mt-0.5 block text-sm text-muted">{i.subtitle}</span>}
                  </Link>
                ))}
              </Card>
            </section>
          ))}
      </div>
    </div>
  );
}
