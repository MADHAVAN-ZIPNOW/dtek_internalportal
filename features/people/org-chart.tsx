"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Network } from "lucide-react";
import { Avatar, Button, Card, EmptyState, ErrorState, PageHeader, Select } from "@/components/ui";
import { api } from "@/lib/client";
import { PageSkeleton, errMsg } from "./common";

type P = { id: string; name: string; designation: string; photoUrl: string; managerId: string | null; location: string };
type Dept = { id: string; name: string; people: P[] };
type Node = P & { children: Node[] };

/** Within a department, people whose manager sits outside it become the roots of that department's tree. */
function build(people: P[]): Node[] {
  const ids = new Set(people.map((p) => p.id));
  const map = new Map<string, Node>(people.map((p) => [p.id, { ...p, children: [] }]));
  const roots: Node[] = [];
  for (const n of map.values()) {
    if (n.managerId && ids.has(n.managerId)) map.get(n.managerId)!.children.push(n); else roots.push(n);
  }
  return roots;
}
const count = (n: Node): number => n.children.reduce((s, c) => s + 1 + count(c), 0);

function NodeView({ n, open, toggle, depth }: { n: Node; open: Set<string>; toggle: (id: string) => void; depth: number }) {
  const isOpen = open.has(n.id);
  const total = count(n);
  return (
    <li role="treeitem" aria-expanded={n.children.length ? isOpen : undefined}>
      <div className="flex items-center gap-2 py-1">
        {n.children.length ? (
          <button onClick={() => toggle(n.id)} aria-label={`${isOpen ? "Collapse" : "Expand"} ${n.name}`} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface2 hover:text-ink">
            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        ) : <span className="h-6 w-6 shrink-0" aria-hidden />}
        <Link href={`/directory/${n.id}`} className="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 shadow-card transition-all hover:border-brand/50 hover:shadow-md">
          <Avatar name={n.name} src={n.photoUrl} size={36} />
          <span className="min-w-0"><span className="block truncate text-sm font-medium text-ink">{n.name}</span><span className="block truncate text-xs text-muted">{n.designation} · {n.location}</span></span>
          {total > 0 && <span className="ml-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand" title={`${total} in this team`}>{total}</span>}
        </Link>
      </div>
      {n.children.length > 0 && isOpen && (
        <ul role="group" className={`ml-3 border-l border-line pl-5 ${depth > 6 ? "" : ""}`}>
          {n.children.map((c) => <NodeView key={c.id} n={c} open={open} toggle={toggle} depth={depth + 1} />)}
        </ul>
      )}
    </li>
  );
}

function DeptTree({ dept, defaultOpen }: { dept: Dept; defaultOpen: boolean }) {
  const roots = React.useMemo(() => build(dept.people), [dept.people]);
  const allParents = React.useMemo(() => dept.people.filter((p) => dept.people.some((c) => c.managerId === p.id)).map((p) => p.id), [dept.people]);
  const [open, setOpen] = React.useState<Set<string>>(() => new Set(defaultOpen ? roots.map((r) => r.id) : []));
  const [show, setShow] = React.useState(defaultOpen);
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button onClick={() => setShow(!show)} aria-expanded={show} className="flex items-center gap-2 text-left">
          {show ? <ChevronDown className="h-5 w-5 text-muted" /> : <ChevronRight className="h-5 w-5 text-muted" />}
          <h2 className="text-[15px] font-semibold text-ink">{dept.name}</h2>
          <span className="rounded-full bg-surface2 px-2 py-0.5 text-xs text-muted">{dept.people.length} people</span>
        </button>
        {show && <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setOpen(new Set(allParents))}>Expand all</Button><Button size="sm" variant="ghost" onClick={() => setOpen(new Set())}>Collapse all</Button></div>}
      </div>
      {show && <ul role="tree" aria-label={`${dept.name} organisation`} className="mt-3">{roots.map((r) => <NodeView key={r.id} n={r} open={open} toggle={toggle} depth={0} />)}</ul>}
    </Card>
  );
}

export function OrgChartView() {
  const q = useQuery({ queryKey: ["org-chart"], queryFn: () => api.get<{ departments: Dept[] }>("/api/people/org-chart"), staleTime: 60_000 });
  const [dept, setDept] = React.useState("");
  const shown = q.data?.departments.filter((d) => !dept || d.id === dept) ?? [];
  return (
    <div>
      <PageHeader title="Org chart" subtitle="Teams by department. Expand a manager to see who reports to them; select anyone to open their profile."
        actions={q.data && <Select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} className="w-auto min-w-[180px]"><option value="">All departments</option>{q.data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>} />
      {q.isLoading ? <PageSkeleton rows={3} /> : q.isError ? <Card><ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /></Card> :
        shown.length === 0 ? <Card><EmptyState icon={<Network className="h-6 w-6" />} title="No departments yet" /></Card> : (
          <div className="space-y-4">{shown.map((d, i) => <DeptTree key={d.id + dept} dept={d} defaultOpen={!!dept || i === 0} />)}</div>
        )}
    </div>
  );
}
