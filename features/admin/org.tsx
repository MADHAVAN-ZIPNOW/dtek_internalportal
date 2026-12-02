"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Card, CardHeader, Confirm, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, Tabs } from "@/components/ui";
import { api, ApiError } from "@/lib/client";

type Dept = { id: string; name: string; code: string; headId: string; head: string; count: number };
type Desig = { id: string; title: string; level: number; count: number };
type Loc = { id: string; name: string; city: string; address: string; count: number; holidays: number };
type Person = { id: string; name: string; email: string; reports: number };
type Org = { departments: Dept[]; designations: Desig[]; locations: Loc[]; people: Person[] };
type Kind = "departments" | "designations" | "locations";
type Tab = Kind | "reporting";

export function OrgAdmin() {
  const qc = useQueryClient();
  const [tab, setTab] = React.useState<Tab>("departments");
  const q = useQuery({ queryKey: ["admin-org"], queryFn: () => api.get<Org>("/api/admin/org") });
  const [edit, setEdit] = React.useState<{ kind: Kind; row: Record<string, unknown> | null } | null>(null);
  const [del, setDel] = React.useState<{ kind: Kind; id: string; name: string } | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-org"] }); qc.invalidateQueries({ queryKey: ["admin-employees"] }); };
  const remove = useMutation({
    mutationFn: (d: { kind: Kind; id: string }) => api.del(`/api/admin/org/${d.kind}/${d.id}`),
    onSuccess: () => { toast.success("Deleted."); setDel(null); refresh(); },
    onError: (e: Error) => { toast.error(e.message); setDel(null); },
  });
  const d = q.data;
  const kind = tab as Kind;

  const Row = ({ title, sub, count, countLabel, onEdit, onDelete }: { title: string; sub?: string; count: number; countLabel: string; onEdit: () => void; onDelete: () => void }) => (
    <li className="flex items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0"><p className="truncate text-sm font-medium">{title}</p>{sub && <p className="truncate text-xs text-muted">{sub}</p>}</div>
      <div className="flex shrink-0 items-center gap-1">
        <span className="mr-2 text-xs text-muted">{count} {countLabel}</span>
        <Button size="icon" variant="ghost" aria-label={`Edit ${title}`} onClick={onEdit}><Pencil className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" aria-label={`Delete ${title}`} onClick={onDelete}><Trash2 className="h-4 w-4" /></Button>
      </div>
    </li>
  );

  return (
    <div>
      <PageHeader title="Departments & locations" subtitle="Maintain the structure employees are assigned to. Items that are in use cannot be deleted."
        actions={tab !== "reporting" && <Button onClick={() => setEdit({ kind, row: null })}><Plus className="h-4 w-4" />Add {tab === "departments" ? "department" : tab === "designations" ? "designation" : "location"}</Button>} />
      <Tabs tabs={[{ id: "departments", label: "Departments", count: d?.departments.length }, { id: "designations", label: "Designations", count: d?.designations.length }, { id: "locations", label: "Locations", count: d?.locations.length }, { id: "reporting", label: "Reporting managers" }]} value={tab} onChange={setTab} />
      <div className="mt-5">
        {q.error ? <Card><ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /></Card> : !d ? <Card className="space-y-3 p-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</Card> : tab === "reporting" ? <Reassign people={d.people} onDone={refresh} /> : (
          <Card>
            {(d[kind] as unknown[]).length === 0 ? <EmptyState title={`No ${kind} yet`} text="Add the first one to get started." /> : (
              <ul className="divide-y divide-line">
                {tab === "departments" && d.departments.map((x) => <Row key={x.id} title={`${x.name} (${x.code})`} sub={x.head ? `Head: ${x.head}` : "No head assigned"} count={x.count} countLabel="people" onEdit={() => setEdit({ kind, row: x })} onDelete={() => setDel({ kind, id: x.id, name: x.name })} />)}
                {tab === "designations" && d.designations.map((x) => <Row key={x.id} title={x.title} sub={`Level ${x.level}`} count={x.count} countLabel="people" onEdit={() => setEdit({ kind, row: x })} onDelete={() => setDel({ kind, id: x.id, name: x.title })} />)}
                {tab === "locations" && d.locations.map((x) => <Row key={x.id} title={x.name} sub={[x.city, x.address].filter(Boolean).join(" · ")} count={x.count} countLabel="people" onEdit={() => setEdit({ kind, row: x })} onDelete={() => setDel({ kind, id: x.id, name: x.name })} />)}
              </ul>
            )}
          </Card>
        )}
      </div>
      {edit && d && <OrgForm kind={edit.kind} row={edit.row} people={d.people} onClose={() => setEdit(null)} onDone={() => { setEdit(null); refresh(); }} />}
      <Confirm open={!!del} danger busy={remove.isPending} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del)} title={`Delete ${del?.name ?? ""}?`} text="This cannot be undone. If anyone is still assigned to it, you will be told and nothing is deleted." />
    </div>
  );
}

function OrgForm({ kind, row, people, onClose, onDone }: { kind: Kind; row: Record<string, unknown> | null; people: Person[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = React.useState<Record<string, string>>(() => ({
    name: String(row?.name ?? ""), code: String(row?.code ?? ""), headId: String(row?.headId ?? ""), title: String(row?.title ?? ""), level: String(row?.level ?? "1"), city: String(row?.city ?? ""), address: String(row?.address ?? ""),
  }));
  const [err, setErr] = React.useState<Record<string, string>>({});
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const payload = () => kind === "departments" ? { name: f.name, code: f.code, headId: f.headId || null } : kind === "designations" ? { title: f.title, level: Number(f.level) } : { name: f.name, city: f.city, address: f.address };
  const save = useMutation({
    mutationFn: () => (row ? api.put(`/api/admin/org/${kind}/${row.id}`, payload()) : api.post(`/api/admin/org/${kind}`, payload())),
    onSuccess: () => { toast.success("Saved."); onDone(); },
    onError: (e) => setErr(e instanceof ApiError ? e.fields ?? { _: e.message } : { _: "Something went wrong." }),
  });
  const noun = kind === "departments" ? "department" : kind === "designations" ? "designation" : "location";
  return (
    <Modal open onClose={onClose} title={`${row ? "Edit" : "Add"} ${noun}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="org-form" loading={save.isPending}>Save</Button></>}>
      <form id="org-form" noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); setErr({}); save.mutate(); }}>
        {kind === "departments" && <>
          <Field label="Name" error={err.name} required><Input value={f.name} onChange={set("name")} /></Field>
          <Field label="Code" error={err.code} required hint="Short, for example ENG."><Input value={f.code} onChange={set("code")} maxLength={8} /></Field>
          <Field label="Department head" error={err.headId}><Select value={f.headId} onChange={set("headId")}><option value="">No head</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        </>}
        {kind === "designations" && <>
          <Field label="Title" error={err.title} required><Input value={f.title} onChange={set("title")} /></Field>
          <Field label="Level" error={err.level} required hint="1 is entry level, higher is more senior."><Input type="number" min={1} max={12} value={f.level} onChange={set("level")} /></Field>
        </>}
        {kind === "locations" && <>
          <Field label="Name" error={err.name} required><Input value={f.name} onChange={set("name")} /></Field>
          <Field label="City" error={err.city} required><Input value={f.city} onChange={set("city")} /></Field>
          <Field label="Address" error={err.address}><Input value={f.address} onChange={set("address")} /></Field>
        </>}
        {err._ && <p role="alert" className="text-sm text-bad">{err._}</p>}
      </form>
    </Modal>
  );
}

function Reassign({ people, onDone }: { people: Person[]; onDone: () => void }) {
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [ask, setAsk] = React.useState(false);
  const [err, setErr] = React.useState("");
  const m = useMutation({
    mutationFn: () => api.post<{ moved: number }>("/api/admin/org/reassign", { fromUserId: from, toUserId: to }),
    onSuccess: (r) => { toast.success(`${r.moved} report${r.moved === 1 ? "" : "s"} moved.`); setAsk(false); setFrom(""); setTo(""); onDone(); },
    onError: (e: Error) => { setAsk(false); setErr(e.message); },
  });
  const managers = people.filter((p) => p.reports > 0);
  const src = people.find((p) => p.id === from);
  return (
    <Card className="max-w-2xl">
      <CardHeader title="Reassign a manager's team" subtitle="Move everyone who reports to one person over to another. Useful when someone leaves or changes role." />
      <form className="mt-4 grid gap-4 px-5 pb-5 sm:grid-cols-2" noValidate onSubmit={(e) => { e.preventDefault(); setErr(""); if (!from || !to) return setErr("Choose both people."); setAsk(true); }}>
        <Field label="Current manager" required><Select value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Select…</option>{managers.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.reports})</option>)}</Select></Field>
        <Field label="New manager" required><Select value={to} onChange={(e) => setTo(e.target.value)}><option value="">Select…</option>{people.filter((p) => p.id !== from).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        {err && <p role="alert" className="text-sm text-bad sm:col-span-2">{err}</p>}
        <div className="sm:col-span-2"><Button type="submit">Reassign team</Button></div>
      </form>
      <Confirm open={ask} onClose={() => setAsk(false)} busy={m.isPending} onConfirm={() => m.mutate()} title="Reassign this team?" text={`All ${src?.reports ?? 0} direct reports of ${src?.name ?? "this manager"} will report to ${people.find((p) => p.id === to)?.name ?? "the new manager"}. This is recorded in the audit log.`} />
    </Card>
  );
}
