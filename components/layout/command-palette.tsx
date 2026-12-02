"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Clock, CornerDownLeft, Search } from "lucide-react";
import { api, qs } from "@/lib/client";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui";

type Group = { type: string; label: string; items: { id: string; title: string; subtitle?: string; href: string }[] };
const SUGGESTED = [
  { title: "Apply for leave", href: "/leave" }, { title: "Raise an IT ticket", href: "/it-helpdesk" }, { title: "View my payslips", href: "/payroll" },
  { title: "Company policies", href: "/documents" }, { title: "Holiday calendar", href: "/leave?tab=holidays" },
];

/** Ctrl/Cmd + K: one search over people, documents, policies, announcements, tickets, requests and FAQs. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [cursor, setCursor] = React.useState(0);
  const [recent, setRecent] = React.useState<string[]>([]);
  React.useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 200); return () => clearTimeout(t); }, [q]);
  React.useEffect(() => {
    if (open) { setQ(""); setCursor(0); try { setRecent(JSON.parse(localStorage.getItem("nx_recent") ?? "[]")); } catch { setRecent([]); } }
  }, [open]);
  const { data, isFetching } = useQuery({ queryKey: ["search", debounced], enabled: open && debounced.length >= 2, queryFn: () => api.get<{ groups: Group[] }>(`/api/search${qs({ q: debounced })}`) });
  const flat = (data?.groups ?? []).flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })));

  const go = (href: string) => {
    if (debounced.length >= 2) { const next = [debounced, ...recent.filter((r) => r !== debounced)].slice(0, 5); try { localStorage.setItem("nx_recent", JSON.stringify(next)); } catch { /* ignore */ } }
    onClose();
    router.push(href);
  };
  if (!open) return null;
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(c + 1, Math.max(flat.length - 1, 0))); }
    if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
    if (e.key === "Enter" && flat[cursor]) go(flat[cursor]!.href);
    else if (e.key === "Enter" && q.trim().length >= 2) go(`/search${qs({ q: q.trim() })}`);
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/50 p-4 pt-[12vh] backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Search" className="pop w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-5 w-5 text-muted" aria-hidden />
          <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setCursor(0); }} onKeyDown={onKey} placeholder="Search people, documents, policies, tickets, FAQs…" aria-label="Search"
            className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted" />
          <kbd className="rounded border border-line px-1.5 py-0.5 text-[11px] text-muted">Esc</kbd>
        </div>
        <div className="max-h-[55vh] overflow-y-auto p-2">
          {debounced.length < 2 && (
            <>
              {recent.length > 0 && <><p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Recent searches</p>
                {recent.map((r) => <button key={r} onClick={() => setQ(r)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface2"><Clock className="h-4 w-4 text-muted" />{r}</button>)}</>}
              <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted">Suggested</p>
              {SUGGESTED.map((s) => <button key={s.href} onClick={() => go(s.href)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-surface2">{s.title}<CornerDownLeft className="h-4 w-4 text-muted" /></button>)}
            </>
          )}
          {debounced.length >= 2 && isFetching && !data && <div className="space-y-2 p-3"><Skeleton /><Skeleton className="w-2/3" /><Skeleton className="w-1/2" /></div>}
          {debounced.length >= 2 && data && flat.length === 0 && <p className="px-3 py-10 text-center text-sm text-muted">No results for “{debounced}”. Try a different word.</p>}
          {data?.groups.map((g) => (
            <div key={g.type}>
              <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted">{g.label}</p>
              {g.items.map((i) => {
                const idx = flat.findIndex((f) => f.id === i.id && f.group === g.label);
                return (
                  <button key={i.id} onMouseEnter={() => setCursor(idx)} onClick={() => go(i.href)} className={cn("flex w-full flex-col rounded-lg px-3 py-2 text-left", idx === cursor && "bg-brand-soft")}>
                    <span className="truncate text-sm font-medium">{i.title}</span>{i.subtitle && <span className="truncate text-xs text-muted">{i.subtitle}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
