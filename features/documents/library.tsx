"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpDown, CheckCircle2, FileText, Plus, Search, ShieldCheck } from "lucide-react";
import { useUser } from "@/components/providers";
import { can } from "@/lib/rbac";
import { api, qs } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Select, Skeleton } from "@/components/ui";
import { DocumentFormModal } from "./document-admin";
import type { DocCategory, DocItem } from "./types";

type ListRes = { items: DocItem[]; total: number; page: number; size: number; categories: DocCategory[]; tags: string[] };
const SIZE = 100;   // one screenful at a time is handled by the page strip (Previous / Next at the bottom), so the list loads in one go

export function DocumentLibrary() {
  const user = useUser();
  const admin = can(user.roles, "content.manage");
  const qc = useQueryClient();
  const [cat, setCat] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [q, setQ] = React.useState("");
  const [tag, setTag] = React.useState("");
  const [sort, setSort] = React.useState("recent");
  const [page, setPage] = React.useState(1);
  const [creating, setCreating] = React.useState(false);
  React.useEffect(() => { const t = setTimeout(() => { setQ(search); setPage(1); }, 250); return () => clearTimeout(t); }, [search]);

  const list = useQuery({ queryKey: ["docs", cat, q, tag, sort, page], queryFn: () => api.get<ListRes>(`/api/documents${qs({ category: cat, q, tag, sort, page, size: SIZE })}`), placeholderData: (p) => p });
  const pending = useQuery({ queryKey: ["docs-pending"], queryFn: () => api.get<{ items: DocItem[]; count: number }>("/api/documents/pending") });
  const cats = list.data?.categories ?? [];
  const totalAll = cats.reduce((s, c) => s + (c.count ?? 0), 0);

  return (
    <>
      <PageHeader title="Documents & policies" subtitle="Company policies, guides and templates, always the latest version."
        actions={admin && <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" />New document</Button>} />

      {!!pending.data?.count && (
        <Card className="mb-5 border-amber-500/40 bg-amber-500/5 p-5" role="region" aria-label="Policies to acknowledge">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warn" aria-hidden />
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold text-ink">Policies to acknowledge <Badge tone="amber" className="ml-1">{pending.data.count}</Badge></h2>
              <p className="text-sm text-muted">You must acknowledge these policies. Open each one, read it, then confirm.</p>
              <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
                {pending.data.items.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="min-w-0"><p className="truncate text-sm font-medium text-ink">{d.title}</p><p className="text-xs text-muted">{d.category.name} · version {d.version}</p></div>
                    <Link href={`/documents/${d.id}`}><Button size="sm">Review</Button></Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Categories" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {[{ id: "", name: "All documents", slug: "", count: totalAll }, ...cats].map((c) => (
            <button key={c.id || "all"} onClick={() => { setCat(c.slug); setPage(1); }} aria-current={cat === c.slug ? "true" : undefined}
              className={`flex shrink-0 items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${cat === c.slug ? "bg-brand-soft text-brand" : "text-muted hover:bg-surface2 hover:text-ink"}`}>
              <span>{c.name}</span><span className="rounded-full bg-surface px-2 text-xs">{c.count ?? 0}</span>
            </button>
          ))}
        </nav>

        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search documents, tags…" aria-label="Search documents" className="pl-9" />
            </div>
            <Select aria-label="Filter by tag" value={tag} onChange={(e) => { setTag(e.target.value); setPage(1); }} className="w-40"><option value="">All tags</option>{list.data?.tags.map((t) => <option key={t} value={t}>#{t}</option>)}</Select>
            <div className="relative"><ArrowUpDown className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
              <Select aria-label="Sort documents" value={sort} onChange={(e) => setSort(e.target.value)} className="w-44 pl-9"><option value="recent">Recently updated</option><option value="oldest">Oldest first</option><option value="title">Title A to Z</option></Select></div>
          </div>

          {list.isLoading ? (
            <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Card key={i} className="space-y-2 p-5"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-4 w-2/3" /></Card>)}</div>
          ) : list.error ? (
            <Card><ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} /></Card>
          ) : !list.data?.items.length ? (
            <Card><EmptyState icon={<FileText className="h-6 w-6" />} title="No documents found" text={q || tag || cat ? "Try a different search, tag or category." : "Nothing has been published yet."} action={(q || tag || cat) && <Button variant="secondary" onClick={() => { setSearch(""); setTag(""); setCat(""); }}>Clear filters</Button>} /></Card>
          ) : (
            <>
              <ul className="space-y-3">
                {list.data.items.map((d) => (
                  <li key={d.id}>
                    <Link href={`/documents/${d.id}`} className="block">
                      <Card className="flex items-start gap-4 p-4 transition-shadow hover:shadow-md sm:p-5">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">{d.mandatory ? <ShieldCheck className="h-5 w-5" /> : <FileText className="h-5 w-5" />}</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-ink">{d.title}</h3>
                            <Badge>{d.category.name}</Badge>
                            {d.mandatory && (d.acknowledged ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" />Acknowledged</Badge> : <Badge tone="amber">Acknowledge</Badge>)}
                            {d.audience.length > 0 && <Badge tone="blue">Restricted</Badge>}
                          </div>
                          {d.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{d.description}</p>}
                          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted"><span>Version {d.version}</span><span>Updated {fmtDate(d.updatedAt)}</span>{d.tags.map((t) => <span key={t}>#{t}</span>)}</p>
                        </div>
                      </Card>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
      <DocumentFormModal open={creating} onClose={() => setCreating(false)} categories={cats} onSaved={() => qc.invalidateQueries({ queryKey: ["docs-pending"] })} />
    </>
  );
}
