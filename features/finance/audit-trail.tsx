"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { Badge, Button, Card, Drawer, Field, Input, Pagination, Select, Skeleton } from "@/components/ui";
import { api, qs } from "@/lib/client";
import { cn, fmtDateTime } from "@/lib/utils";
import { diffValues } from "@/lib/finance/reports-math";
import { FIN, TabEmpty, TabError, errText } from "./shared";

type Item = { id: string; at: string; actor: { id: string; name: string } | null; action: string; entity: string; entityId: string; detail: string; ip: string; meta: { before?: unknown; after?: unknown; [k: string]: unknown } | null };
type Res = { page: number; size: number; total: number; items: Item[]; facets: { entities: string[]; actions: string[]; actors: { id: string; name: string }[] } };
const SIZE = 15;
const pretty = (s: string) => s.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const tone = (a: string) => (/void|cancel|reject|delete/.test(a) ? "red" : /approve|paid|post|create|send/.test(a) ? "green" : /export/.test(a) ? "blue" : "brand") as "red" | "green" | "blue" | "brand";

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function Detail({ item, onClose }: { item: Item; onClose: () => void }) {
  const meta = item.meta ?? {};
  const { before, after, ...other } = meta;
  const rows = before !== undefined || after !== undefined ? diffValues(before, after) : [];
  const extra = Object.keys(other).length ? other : null;
  return (
    <Drawer open onClose={onClose} title={`${pretty(item.action)}: ${item.entity}`}>
      <div className="space-y-6">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-muted">When</dt><dd>{fmtDateTime(item.at)}</dd></div>
          <div><dt className="text-xs text-muted">Who</dt><dd>{item.actor?.name ?? "System"}</dd></div>
          <div><dt className="text-xs text-muted">Record</dt><dd>{item.entity}</dd></div>
          <div><dt className="text-xs text-muted">Record id</dt><dd className="break-all font-mono text-xs">{item.entityId || "–"}</dd></div>
          <div className="col-span-2"><dt className="text-xs text-muted">What happened</dt><dd>{item.detail || "–"}</dd></div>
        </dl>
        {rows.length > 0 ? (
          <section>
            <h4 className="mb-2 text-sm font-semibold">Changes</h4>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-sm">
                <caption className="sr-only">Field by field: before and after</caption>
                <thead><tr className="border-b border-line bg-surface2/60 text-left text-xs uppercase tracking-wide text-muted"><th scope="col" className="px-3 py-2 font-medium">Field</th><th scope="col" className="px-3 py-2 font-medium">Before</th><th scope="col" className="px-3 py-2 font-medium">After</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.field} className={cn("border-b border-line/60 last:border-0", r.changed && "bg-amber-500/5")}>
                      <th scope="row" className="px-3 py-2 text-left font-mono text-xs font-medium">{r.field}</th>
                      <td className={cn("break-words px-3 py-2", r.changed && r.before !== null && "text-bad line-through decoration-bad/40")}>{r.before ?? <span className="text-muted">(none)</span>}</td>
                      <td className={cn("break-words px-3 py-2", r.changed && r.after !== null && "font-medium text-ok")}>{r.after ?? <span className="text-muted">(removed)</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted">Changed fields are listed first and shaded.</p>
          </section>
        ) : <p className="text-sm text-muted">No before / after values were recorded for this action.</p>}
        {extra && <section><h4 className="mb-2 text-sm font-semibold">Other details</h4><pre className="overflow-x-auto rounded-xl border border-line bg-surface2/60 p-3 text-xs">{JSON.stringify(extra, null, 2)}</pre></section>}
      </div>
    </Drawer>
  );
}

/** Finance audit trail: who created, edited, approved, exported or voided any record, and when. Read-only. */
export function AuditTrail() {
  const [f, setF] = React.useState({ entity: "", action: "", actor: "", from: "", to: "", q: "" });
  const [page, setPage] = React.useState(1);
  const [open, setOpen] = React.useState<Item | null>(null);
  const set = (k: keyof typeof f, v: string) => { setF((p) => ({ ...p, [k]: v })); setPage(1); };
  const text = useDebounced(f.q);
  const bad = !!f.from && !!f.to && f.from > f.to;
  const params = { entity: f.entity, action: f.action, actor: f.actor, from: f.from, to: f.to, q: text, page, size: SIZE };
  const q = useQuery({ queryKey: [FIN, "audit", params], queryFn: () => api.get<Res>(`${FIN}/audit${qs(params)}`), enabled: !bad, placeholderData: (p) => p });
  const facets = q.data?.facets;
  const filtered = Object.values({ ...f, q: text }).some(Boolean);

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Field label="Record type"><Select value={f.entity} onChange={(e) => set("entity", e.target.value)}><option value="">All</option>{facets?.entities.map((x) => <option key={x} value={x}>{x}</option>)}</Select></Field>
          <Field label="Action"><Select value={f.action} onChange={(e) => set("action", e.target.value)}><option value="">All</option>{facets?.actions.map((x) => <option key={x} value={x}>{pretty(x)}</option>)}</Select></Field>
          <Field label="Person"><Select value={f.actor} onChange={(e) => set("actor", e.target.value)}><option value="">Anyone</option>{facets?.actors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
          <Field label="From"><Input type="date" value={f.from} onChange={(e) => set("from", e.target.value)} /></Field>
          <Field label="To" error={bad ? "The start date is after the end date." : undefined}><Input type="date" value={f.to} onChange={(e) => set("to", e.target.value)} /></Field>
          <Field label="Search"><Input type="search" value={f.q} onChange={(e) => set("q", e.target.value)} placeholder="Number or text" aria-label="Search the audit trail" /></Field>
        </div>
      </Card>

      {q.isLoading ? <div aria-busy="true" aria-label="Loading" className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-xl" />)}</div>
        : q.isError ? <TabError message={errText(q.error)} onRetry={() => q.refetch()} />
        : !q.data || q.data.items.length === 0 ? <TabEmpty title={filtered ? "No matching entries" : "No finance activity yet"} text={filtered ? "Try removing a filter." : "Every create, edit, approval, payment, void and export in Finance will be listed here."} action={filtered ? <Button variant="secondary" onClick={() => { setF({ entity: "", action: "", actor: "", from: "", to: "", q: "" }); setPage(1); }}>Clear filters</Button> : undefined} />
        : (
          <Card>
            <div className="overflow-x-auto p-2">
              <table className="w-full min-w-[720px] text-sm">
                <caption className="sr-only">Finance audit trail, newest first</caption>
                <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">{["When", "Who", "Action", "Record", "Details", ""].map((h, i) => <th key={i} scope="col" className="px-3 py-2 font-medium">{h || <span className="sr-only">View changes</span>}</th>)}</tr></thead>
                <tbody>
                  {q.data.items.map((r) => (
                    <tr key={r.id} className="cursor-pointer border-b border-line/60 last:border-0 hover:bg-surface2/50" onClick={() => setOpen(r)}>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted">{fmtDateTime(r.at)}</td>
                      <td className="px-3 py-2.5 font-medium text-ink">{r.actor?.name ?? "System"}</td>
                      <td className="px-3 py-2.5"><Badge tone={tone(r.action)}>{pretty(r.action)}</Badge></td>
                      <td className="px-3 py-2.5"><span className="font-medium">{r.entity}</span>{r.entityId && <span className="ml-1.5 font-mono text-xs text-muted">{r.entityId.slice(0, 10)}</span>}</td>
                      <td className="max-w-[28ch] truncate px-3 py-2.5 text-muted" title={r.detail}>{r.detail}</td>
                      <td className="px-3 py-2.5 text-right"><Button variant="ghost" size="sm" aria-label={`View changes: ${pretty(r.action)} ${r.entity}`} onClick={(e) => { e.stopPropagation(); setOpen(r); }}><Eye className="h-4 w-4" aria-hidden /></Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 pb-3"><Pagination page={q.data.page} size={q.data.size} total={q.data.total} onPage={setPage} /></div>
          </Card>
        )}
      {open && <Detail item={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
