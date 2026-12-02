"use client";
/** The requester's list ("My requests" / "My tickets") and the staff queue, shared by the HR and IT modules. */
import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ClipboardList, UserX } from "lucide-react";
import { Avatar, Button, Field, Modal, Select, Stat, StatusBadge, label } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { errMsg, PriorityBadge, SlaBadge, STATUSES, PRIORITIES, WorkDetail, type Person, type WorkRow } from "./work-item";

const statusOptions = STATUSES.map((s) => ({ value: s, label: label(s) }));
const priorityOptions = [...PRIORITIES].reverse().map((s) => ({ value: s, label: label(s) }));
const catOptions = (cats: string[]) => cats.map((c) => ({ value: c, label: label(c) }));
const SLA_ORDER: Record<string, number> = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

/** Opens the drawer for ?open=<id> (used by notification links). */
function useOpenParam() {
  const sp = useSearchParams();
  const [id, setId] = React.useState<string | null>(sp.get("open"));
  React.useEffect(() => { const o = sp.get("open"); if (o) setId(o); }, [sp]);
  return [id, setId] as const;
}

export function MyWorkTable({ listUrl, categories, noun, emptyAction }: { listUrl: string; categories: string[]; noun: string; emptyAction?: React.ReactNode }) {
  const q = useQuery({ queryKey: [listUrl], queryFn: () => api.get<{ items: WorkRow[] }>(listUrl).then((r) => r.items) });
  const [open, setOpen] = useOpenParam();
  const cols: Column<WorkRow>[] = [
    { key: "code", header: "Number", sortValue: (r) => r.code, cell: (r) => <span className="font-mono text-xs font-medium text-brand">{r.code}</span> },
    { key: "subject", header: noun === "ticket" ? "Issue" : "Request", sortValue: (r) => r.subject, cell: (r) => <span className="line-clamp-2 min-w-[180px] font-medium text-ink">{r.subject}</span> },
    { key: "category", header: "Category", sortValue: (r) => r.category, hideOnMobile: true, cell: (r) => label(r.category) },
    { key: "priority", header: "Priority", sortValue: (r) => SLA_ORDER[r.priority] ?? 0, hideOnMobile: true, cell: (r) => <PriorityBadge p={r.priority} />, csv: (r) => r.priority },
    { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusBadge status={r.status} />, csv: (r) => r.status },
    { key: "dueAt", header: "Target", sortValue: (r) => new Date(r.dueAt), cell: (r) => <SlaBadge dueAt={r.dueAt} status={r.status} />, csv: (r) => fmtDate(r.dueAt) },
    { key: "createdAt", header: "Raised", sortValue: (r) => new Date(r.createdAt), hideOnMobile: true, cell: (r) => fmtDate(r.createdAt), csv: (r) => fmtDate(r.createdAt) },
  ];
  return (
    <>
      <DataTable
        rows={q.data} columns={cols} loading={q.isLoading} error={q.isError ? errMsg(q.error) : null} onRetry={() => q.refetch()}
        searchText={(r) => `${r.code} ${r.subject} ${r.description}`}
        filters={[
          { label: "Status", options: statusOptions, test: (r, v) => r.status === v },
          { label: "Category", options: catOptions(categories), test: (r, v) => r.category === v },
        ]}
        onRowClick={(r) => setOpen(r.id)} exportName={`my-${noun}s`}
        empty={{ title: `No ${noun}s yet`, text: `When you raise a ${noun} you can follow its progress here.`, action: emptyAction }}
      />
      <WorkDetail base={listUrl} id={open} onClose={() => setOpen(null)} />
    </>
  );
}

export function StaffQueue({ listUrl, categories, noun, exportName, extraStats }: { listUrl: string; categories: string[]; noun: string; exportName: string; extraStats?: React.ReactNode }) {
  type Resp = { items: WorkRow[]; stats: { open: number; overdue: number; resolvedMonth: number; unassigned: number }; staff: Person[] };
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [listUrl], queryFn: () => api.get<Resp>(listUrl), refetchInterval: 60_000 });
  const [open, setOpen] = useOpenParam();
  const [bulk, setBulk] = React.useState<{ rows: WorkRow[]; assignee: string } | null>(null);
  const staff = q.data?.staff ?? [];

  const run = useMutation({
    mutationFn: (b: { ids: string[]; assigneeId?: string | null; status?: string }) => api.post<{ updated: number }>(`${listUrl}/bulk`, b),
    onSuccess: (r) => { toast.success(`${r.updated} updated`); qc.invalidateQueries({ queryKey: [listUrl] }); setBulk(null); },
    onError: (e) => toast.error(errMsg(e)),
  });

  const cols: Column<WorkRow>[] = [
    { key: "code", header: "Number", sortValue: (r) => r.code, cell: (r) => <span className={`flex items-center gap-2 font-mono text-xs font-medium ${r.overdue ? "text-bad" : "text-brand"}`}>{r.overdue && <AlertTriangle className="h-3.5 w-3.5" aria-label="SLA breached" />}{r.code}</span> },
    { key: "subject", header: "Subject", sortValue: (r) => r.subject, cell: (r) => <div className="min-w-[200px]"><p className="line-clamp-1 font-medium text-ink">{r.subject}</p><p className="text-xs text-muted">{r.requester.name}</p></div>, csv: (r) => r.subject },
    { key: "requester", header: "Requester", hideOnMobile: true, csv: (r) => r.requester.name, cell: (r) => <span className="flex items-center gap-2"><Avatar name={r.requester.name} size={22} />{r.requester.name}</span> },
    { key: "category", header: "Category", sortValue: (r) => r.category, hideOnMobile: true, cell: (r) => label(r.category) },
    { key: "priority", header: "Priority", sortValue: (r) => SLA_ORDER[r.priority] ?? 0, cell: (r) => <PriorityBadge p={r.priority} />, csv: (r) => r.priority },
    { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusBadge status={r.status} />, csv: (r) => r.status },
    { key: "assignee", header: "Assignee", sortValue: (r) => r.assignee?.name ?? "~", hideOnMobile: true, cell: (r) => r.assignee ? r.assignee.name : <span className="text-muted">Unassigned</span>, csv: (r) => r.assignee?.name ?? "" },
    { key: "dueAt", header: "SLA", sortValue: (r) => new Date(r.dueAt), cell: (r) => <SlaBadge dueAt={r.dueAt} status={r.status} />, csv: (r) => `${fmtDate(r.dueAt)}${r.overdue ? " (overdue)" : ""}` },
    { key: "createdAt", header: "Raised", sortValue: (r) => new Date(r.createdAt), hideOnMobile: true, cell: (r) => fmtDate(r.createdAt), csv: (r) => fmtDate(r.createdAt) },
  ];
  const s = q.data?.stats;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Open" value={s?.open ?? "–"} icon={<ClipboardList className="h-5 w-5" />} hint="Open, in progress or on hold" />
        <Stat label="Overdue" value={s?.overdue ?? "–"} tone={s?.overdue ? "red" : "gray"} icon={<AlertTriangle className="h-5 w-5" />} hint="Past the SLA target" />
        <Stat label="Unassigned" value={s?.unassigned ?? "–"} tone="amber" icon={<UserX className="h-5 w-5" />} hint="Waiting for an owner" />
        <Stat label="Resolved this month" value={s?.resolvedMonth ?? "–"} tone="green" icon={<CheckCircle2 className="h-5 w-5" />} />
      </div>
      {extraStats}
      <DataTable
        rows={q.data?.items} columns={cols} loading={q.isLoading} error={q.isError ? errMsg(q.error) : null} onRetry={() => q.refetch()}
        searchText={(r) => `${r.code} ${r.subject} ${r.requester.name} ${r.assignee?.name ?? ""}`}
        filters={[
          { label: "Status", options: [...statusOptions, { value: "ACTIVE", label: "Active (not resolved)" }], test: (r, v) => (v === "ACTIVE" ? !["RESOLVED", "CLOSED"].includes(r.status) : r.status === v) },
          { label: "Category", options: catOptions(categories), test: (r, v) => r.category === v },
          { label: "Priority", options: priorityOptions, test: (r, v) => r.priority === v },
          { label: "Assignee", options: [{ value: "NONE", label: "Unassigned" }, ...staff.map((p) => ({ value: p.id, label: p.name }))], test: (r, v) => (v === "NONE" ? !r.assignee : r.assignee?.id === v) },
          { label: "SLA", options: [{ value: "overdue", label: "Overdue" }, { value: "ok", label: "Within target" }], test: (r, v) => (v === "overdue" ? r.overdue : !r.overdue) },
        ]}
        selectable
        bulkActions={[
          { label: "Assign…", run: (rows) => setBulk({ rows, assignee: "" }) },
          { label: "Mark in progress", run: (rows) => run.mutate({ ids: rows.map((r) => r.id), status: "IN_PROGRESS" }) },
          { label: `Close ${noun}s`, run: (rows) => run.mutate({ ids: rows.map((r) => r.id), status: "CLOSED" }), danger: true },
        ]}
        onRowClick={(r) => setOpen(r.id)} exportName={exportName} pageSize={10}
        empty={{ title: `No ${noun}s in the queue`, text: "New submissions will appear here." }}
      />
      <Modal open={!!bulk} onClose={() => setBulk(null)} title={`Assign ${bulk?.rows.length ?? 0} ${noun}${bulk?.rows.length === 1 ? "" : "s"}`}
        footer={<><Button variant="secondary" onClick={() => setBulk(null)}>Cancel</Button><Button loading={run.isPending} disabled={!bulk?.assignee} onClick={() => bulk && run.mutate({ ids: bulk.rows.map((r) => r.id), assigneeId: bulk.assignee })}>Assign</Button></>}>
        <Field label="Assign to" required hint="The assignee and each requester are notified.">
          <Select value={bulk?.assignee ?? ""} onChange={(e) => bulk && setBulk({ ...bulk, assignee: e.target.value })}>
            <option value="">Choose a team member</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
      </Modal>
      <WorkDetail base={listUrl} id={open} onClose={() => setOpen(null)} admin staff={staff} />
    </div>
  );
}
