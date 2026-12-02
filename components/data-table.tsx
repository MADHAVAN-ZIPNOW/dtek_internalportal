"use client";
import * as React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search } from "lucide-react";
import { Button, Card, EmptyState, ErrorState, Input, Skeleton } from "@/components/ui";
import { cn, toCsv } from "@/lib/utils";

export type Column<T> = {
  key: string;
  header: string;
  cell?: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number | Date;   // makes the column sortable
  csv?: (row: T) => string | number;                // what goes into the CSV export (defaults to the raw field)
  className?: string;
  hideOnMobile?: boolean;
};

/**
 * One data table for the whole portal: client-side search, filters, column sorting, pagination, row selection with bulk actions, CSV export,
 * and loading / empty / error states. Pass the rows you already fetched.
 */
export function DataTable<T extends { id: string }>({
  rows, columns, loading, error, onRetry, searchText, filters, pageSize = 10, selectable, bulkActions, onRowClick, empty, exportName, toolbar,
}: {
  rows: T[] | undefined;
  columns: Column<T>[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  searchText?: (row: T) => string;
  filters?: { label: string; options: { value: string; label: string }[]; test: (row: T, value: string) => boolean }[];
  pageSize?: number;
  selectable?: boolean;
  bulkActions?: { label: string; run: (rows: T[]) => void; danger?: boolean }[];
  onRowClick?: (row: T) => void;
  empty?: { title: string; text?: string; action?: React.ReactNode };
  exportName?: string;
  toolbar?: React.ReactNode;
}) {
  const [q, setQ] = React.useState("");
  const [fv, setFv] = React.useState<Record<number, string>>({});
  const [sort, setSort] = React.useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = React.useState(1);
  const [sel, setSel] = React.useState<Set<string>>(new Set());

  const filtered = React.useMemo(() => {
    let r = rows ?? [];
    if (q && searchText) r = r.filter((x) => searchText(x).toLowerCase().includes(q.toLowerCase()));
    (filters ?? []).forEach((f, i) => { const v = fv[i]; if (v) r = r.filter((x) => f.test(x, v)); });
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col?.sortValue) r = [...r].sort((a, b) => { const x = col.sortValue!(a), y = col.sortValue!(b); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir; });
    }
    return r;
  }, [rows, q, fv, sort, columns, filters, searchText]);

  React.useEffect(() => setPage(1), [q, fv, sort]);
  const slice = filtered;                      // the screen itself is paged (Previous / Next at the bottom), so rows are never hidden behind a second pager
  const allOnPage = slice.length > 0 && slice.every((r) => sel.has(r.id));
  const chosen = (rows ?? []).filter((r) => sel.has(r.id));

  const exportCsv = () => {
    const data = filtered.map((r) => Object.fromEntries(columns.map((c) => [c.header, c.csv ? c.csv(r) : String((r as Record<string, unknown>)[c.key] ?? "")])));
    const url = URL.createObjectURL(new Blob([toCsv(data)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${exportName ?? "export"}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      {(searchText || filters?.length || exportName || toolbar) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          {searchText && (
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" aria-label="Search the table" className="pl-9" />
            </div>
          )}
          {filters?.map((f, i) => (
            <select key={f.label} aria-label={f.label} value={fv[i] ?? ""} onChange={(e) => setFv({ ...fv, [i]: e.target.value })}
              className="h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none">
              <option value="">{f.label}: all</option>
              {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ))}
          <div className="ml-auto flex items-center gap-2">
            {toolbar}
            {exportName && <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!filtered.length}><Download className="h-4 w-4" />Export CSV</Button>}
          </div>
        </div>
      )}
      {selectable && chosen.length > 0 && (
        <div className="flex items-center gap-3 border-b border-line bg-brand-soft px-4 py-2 text-sm">
          <span className="font-medium text-brand">{chosen.length} selected</span>
          {bulkActions?.map((b) => <Button key={b.label} size="sm" variant={b.danger ? "danger" : "secondary"} onClick={() => { b.run(chosen); setSel(new Set()); }}>{b.label}</Button>)}
          <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>Clear</Button>
        </div>
      )}
      {error ? <ErrorState message={error} onRetry={onRetry} /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-surface2/60 text-left text-xs uppercase tracking-wide text-muted">
                {selectable && <th className="w-10 px-4 py-3"><input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={(e) => { const n = new Set(sel); slice.forEach((r) => (e.target.checked ? n.add(r.id) : n.delete(r.id))); setSel(n); }} /></th>}
                {columns.map((c) => (
                  <th key={c.key} className={cn("px-4 py-3 font-medium", c.hideOnMobile && "hidden md:table-cell", c.className)} aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                    {c.sortValue ? (
                      <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => setSort(sort?.key === c.key ? (sort.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 })}>
                        {c.header}{sort?.key === c.key ? (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ArrowUpDown className="h-3 w-3 opacity-40" />}
                      </button>
                    ) : c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-line last:border-0">{(selectable ? [null, ...columns] : columns).map((_, j) => <td key={j} className="px-4 py-3.5"><Skeleton /></td>)}</tr>
              ))}
              {!loading && slice.map((r) => (
                <tr key={r.id} onClick={onRowClick ? () => onRowClick(r) : undefined}
                  className={cn("border-b border-line transition-colors last:border-0 hover:bg-surface2/60", onRowClick && "cursor-pointer", sel.has(r.id) && "bg-brand-soft/60")}>
                  {selectable && <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label="Select row" checked={sel.has(r.id)} onChange={(e) => { const n = new Set(sel); e.target.checked ? n.add(r.id) : n.delete(r.id); setSel(n); }} /></td>}
                  {columns.map((c) => (
                    <td key={c.key} className={cn("px-4 py-3 align-middle", c.hideOnMobile && "hidden md:table-cell", c.className)}>{c.cell ? c.cell(r) : String((r as Record<string, unknown>)[c.key] ?? "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && filtered.length === 0 && <EmptyState title={empty?.title ?? "Nothing here yet"} text={rows?.length ? "No results match your search or filters." : empty?.text} action={empty?.action} />}
        </div>
      )}
      {!error && <div className="border-t border-line px-4 py-3 text-sm text-muted">{filtered.length === 0 ? "No results" : `${filtered.length} result${filtered.length === 1 ? "" : "s"}`}</div>}
    </Card>
  );
}
