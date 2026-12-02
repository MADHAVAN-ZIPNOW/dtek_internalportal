"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Search } from "lucide-react";
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Skeleton } from "@/components/ui";
import { api, qs } from "@/lib/client";
import { fmtDateTime } from "@/lib/utils";

type Item = { id: string; at: string; action: string; entity: string; entityId: string; detail: string; actor: string; actorEmail: string };
type Res = { items: Item[]; total: number; page: number; size: number; facets: { actions: string[]; entities: string[] } };
const SIZE = 20;
const selectCls = "h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none";

function useDebounced<T>(v: T, ms = 350) {
  const [d, setD] = React.useState(v);
  React.useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

export function AuditAdmin() {
  const [f, setF] = React.useState({ q: "", actor: "", action: "", entity: "", from: "", to: "" });
  const [page, setPage] = React.useState(1);
  const dq = useDebounced({ q: f.q, actor: f.actor });
  const filters = { ...dq, action: f.action, entity: f.entity, from: f.from, to: f.to };
  const { data, isLoading, error, refetch, isFetching } = useQuery({ queryKey: ["admin-audit", filters, page], placeholderData: (p) => p, queryFn: () => api.get<Res>(`/api/admin/audit${qs({ ...filters, page, size: SIZE })}`) });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setPage(1); }
  const dirty = Object.values(f).some(Boolean);

  return (
    <div>
      <PageHeader title="Audit log" subtitle="A tamper-evident record of sensitive actions across the portal."
        actions={<a href={`/api/admin/export${qs({ ...filters, entity: "audit", filterEntity: filters.entity })}`}><Button variant="secondary"><Download className="h-4 w-4" />Export CSV</Button></a>} />
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-end gap-2 border-b border-line p-3">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input value={f.q} onChange={set("q")} placeholder="Search details…" aria-label="Search the audit log" className="pl-9" />
          </div>
          <Input value={f.actor} onChange={set("actor")} placeholder="Actor name or email" aria-label="Filter by actor" className="w-48" />
          <select aria-label="Action" value={f.action} onChange={set("action")} className={selectCls}><option value="">Action: all</option>{data?.facets.actions.map((a) => <option key={a}>{a}</option>)}</select>
          <select aria-label="Entity" value={f.entity} onChange={set("entity")} className={selectCls}><option value="">Entity: all</option>{data?.facets.entities.map((a) => <option key={a}>{a}</option>)}</select>
          <label className="flex items-center gap-1.5 text-xs text-muted">From<Input type="date" value={f.from} onChange={set("from")} max={f.to || undefined} className="w-40" /></label>
          <label className="flex items-center gap-1.5 text-xs text-muted">To<Input type="date" value={f.to} onChange={set("to")} min={f.from || undefined} className="w-40" /></label>
          {dirty && <Button variant="ghost" size="sm" onClick={() => { setF({ q: "", actor: "", action: "", entity: "", from: "", to: "" }); setPage(1); }}>Clear</Button>}
        </div>
        {error ? <ErrorState message={(error as Error).message} onRetry={() => refetch()} /> : (
          <div className={`overflow-x-auto transition-opacity ${isFetching && !isLoading ? "opacity-60" : ""}`}>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line bg-surface2/60 text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3 font-medium">When</th><th className="px-4 py-3 font-medium">Actor</th><th className="px-4 py-3 font-medium">Action</th><th className="hidden px-4 py-3 font-medium md:table-cell">Entity</th><th className="px-4 py-3 font-medium">Detail</th>
              </tr></thead>
              <tbody>
                {isLoading && Array.from({ length: 8 }).map((_, i) => <tr key={i} className="border-b border-line">{Array.from({ length: 5 }).map((_, j) => <td key={j} className="px-4 py-3.5"><Skeleton /></td>)}</tr>)}
                {data?.items.map((a) => (
                  <tr key={a.id} className="border-b border-line align-top last:border-0 hover:bg-surface2/40">
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{fmtDateTime(a.at)}</td>
                    <td className="px-4 py-3"><p className="font-medium">{a.actor}</p>{a.actorEmail && <p className="text-xs text-muted">{a.actorEmail}</p>}</td>
                    <td className="px-4 py-3"><Badge tone="brand">{a.action}</Badge></td>
                    <td className="hidden px-4 py-3 md:table-cell">{a.entity}{a.entityId && <p className="max-w-[120px] truncate text-xs text-muted" title={a.entityId}>{a.entityId}</p>}</td>
                    <td className="max-w-md px-4 py-3 text-muted"><span className="line-clamp-3 break-words">{a.detail || "—"}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data && data.items.length === 0 && <EmptyState title="No matching entries" text={dirty ? "Try removing some filters." : "Actions will be recorded here as people use the portal."} />}
          </div>
        )}
        {!error && <div className="border-t border-line px-4 pb-3"><Pagination page={page} size={SIZE} total={data?.total ?? 0} onPage={setPage} /></div>}
      </Card>
    </div>
  );
}
