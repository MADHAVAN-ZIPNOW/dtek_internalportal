"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Save, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Badge, Button, Card, CardHeader, Confirm, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, Tabs } from "@/components/ui";
import { ApiError, api } from "@/lib/client";
import { useDebounced } from "@/features/people/common";
import { todayKey } from "./dates";
import { fmtDay } from "./types";

type LType = { id: string; name: string; code: string; annualQuota: number; carryForward: boolean; requiresAttachment: boolean; paid: boolean; active: boolean; color: string };
type Hol = { id: string; name: string; date: string; optional: boolean; locationId: string | null; location: string | null };
type Tab = "types" | "holidays" | "balances" | "workflow";
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
const fieldsOf = (e: unknown) => (e instanceof ApiError ? e.fields ?? {} : {});
const Check = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--color-brand,#6366f1)]" />{label}</label>
);

/* ---------------- leave types ---------------- */
function TypesTab() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-types"], queryFn: () => api.get<{ items: LType[] }>("/api/admin/leave/types") });
  const blank: Omit<LType, "id"> = { name: "", code: "", annualQuota: 10, carryForward: false, requiresAttachment: false, paid: true, active: true, color: "#6366f1" };
  const [edit, setEdit] = React.useState<(Omit<LType, "id"> & { id?: string }) | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (t: Omit<LType, "id"> & { id?: string }) => { const { id, ...body } = t; return id ? api.patch(`/api/admin/leave/types/${id}`, body) : api.post("/api/admin/leave/types", body); },
    onSuccess: () => { toast.success("Leave type saved"); setEdit(null); qc.invalidateQueries({ queryKey: ["admin-types"] }); qc.invalidateQueries({ queryKey: ["leave-overview"] }); },
    onError: (e) => { setErrors(fieldsOf(e)); toast.error(errMsg(e)); },
  });
  const toggle = useMutation({
    mutationFn: (t: LType) => { const { id, ...body } = t; return api.patch(`/api/admin/leave/types/${id}`, { ...body, active: !t.active }); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-types"] }); qc.invalidateQueries({ queryKey: ["leave-overview"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const set = <K extends keyof LType>(k: K, v: LType[K]) => { setEdit((x) => x && { ...x, [k]: v }); setErrors((x) => ({ ...x, [k]: "" })); };

  return (
    <Card>
      <CardHeader title="Leave types" subtitle="Quotas apply to each employee per calendar year." action={<Button size="sm" onClick={() => { setErrors({}); setEdit(blank); }}><Plus className="h-4 w-4" aria-hidden />New leave type</Button>} />
      <div className="p-5 pt-3">
        {q.isLoading ? <Skeleton className="h-40" /> : q.isError ? <ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /> : q.data!.items.length === 0 ? <EmptyState title="No leave types" text="Create the first leave type to start." /> : (
          <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="text-xs text-muted"><tr><th className="py-2 pr-3 font-medium">Type</th><th className="px-3 font-medium">Quota</th><th className="px-3 font-medium">Rules</th><th className="px-3 font-medium">Active</th><th /></tr></thead>
            <tbody className="divide-y divide-line">
              {q.data!.items.map((t) => (
                <tr key={t.id} className={t.active ? "" : "opacity-60"}>
                  <td className="py-3 pr-3"><span className="flex items-center gap-2 font-medium"><span className="h-3 w-3 rounded-full" style={{ background: t.color }} aria-hidden />{t.name}<span className="text-xs text-muted">{t.code}</span></span></td>
                  <td className="px-3">{t.code === "WFH" ? <span className="text-muted">No balance</span> : `${t.annualQuota} days`}</td>
                  <td className="px-3"><span className="flex flex-wrap gap-1">{t.carryForward && <Badge tone="blue">Carry forward</Badge>}{t.requiresAttachment && <Badge tone="amber">Document required</Badge>}{!t.paid && <Badge tone="gray">Unpaid</Badge>}{t.code === "WFH" && <Badge tone="blue">Approval only, no balance</Badge>}</span></td>
                  <td className="px-3"><button role="switch" aria-checked={t.active} aria-label={`${t.name} active`} disabled={toggle.isPending} onClick={() => toggle.mutate(t)} className={`relative h-6 w-11 rounded-full transition-colors ${t.active ? "bg-brand" : "bg-line"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${t.active ? "left-[22px]" : "left-0.5"}`} /></button></td>
                  <td className="text-right"><Button size="sm" variant="ghost" onClick={() => { setErrors({}); setEdit(t); }} aria-label={`Edit ${t.name}`}><Pencil className="h-4 w-4" /></Button></td>
                </tr>
              ))}
            </tbody></table></div>
        )}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit leave type" : "New leave type"} footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} onClick={() => edit && save.mutate(edit)}>Save</Button></>}>
        {edit && (
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(edit); }}>
            <Field label="Name" required error={errors.name}><Input value={edit.name} onChange={(e) => set("name", e.target.value)} maxLength={60} /></Field>
            <Field label="Code" required error={errors.code} hint="Up to 6 characters"><Input value={edit.code} onChange={(e) => set("code", e.target.value.toUpperCase())} maxLength={6} /></Field>
            <Field label="Annual quota (days)" required error={errors.annualQuota} hint={edit.code === "WFH" ? "Fixed at 0: work from home needs approval but has no balance." : undefined}><Input type="number" min={0} max={365} value={edit.code === "WFH" ? 0 : edit.annualQuota} disabled={edit.code === "WFH"} onChange={(e) => set("annualQuota", Number(e.target.value))} /></Field>
            <Field label="Colour" error={errors.color}><Input type="color" value={edit.color} onChange={(e) => set("color", e.target.value)} className="p-1" /></Field>
            <div className="space-y-2 sm:col-span-2">
              <Check label="Unused days carry forward to next year" checked={edit.carryForward} onChange={(v) => set("carryForward", v)} />
              <Check label="Supporting document required" checked={edit.requiresAttachment} onChange={(v) => set("requiresAttachment", v)} />
              <Check label="Paid leave" checked={edit.paid} onChange={(v) => set("paid", v)} />
              <Check label="Active (employees can apply)" checked={edit.active} onChange={(v) => set("active", v)} />
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}

/* ---------------- holidays ---------------- */
function HolidaysAdmin() {
  const qc = useQueryClient();
  const [year, setYear] = React.useState(Number(todayKey().slice(0, 4)));
  const q = useQuery({ queryKey: ["admin-holidays", year], queryFn: () => api.get<{ items: Hol[] }>(`/api/admin/leave/holidays?year=${year}`) });
  const locs = useQuery({ queryKey: ["people-meta"], queryFn: () => api.get<{ locations: { id: string; name: string }[] }>("/api/people/meta"), staleTime: 5 * 60_000 });
  const [edit, setEdit] = React.useState<{ id?: string; name: string; date: string; optional: boolean; locationId: string } | null>(null);
  const [del, setDel] = React.useState<Hol | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-holidays"] }); qc.invalidateQueries({ queryKey: ["holidays"] }); };
  const save = useMutation({
    mutationFn: (h: NonNullable<typeof edit>) => { const body = { name: h.name, date: h.date, optional: h.optional, locationId: h.locationId || null }; return h.id ? api.patch(`/api/admin/leave/holidays/${h.id}`, body) : api.post("/api/admin/leave/holidays", body); },
    onSuccess: () => { toast.success("Holiday saved"); setEdit(null); refresh(); },
    onError: (e) => { setErrors(fieldsOf(e)); toast.error(errMsg(e)); },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/api/admin/leave/holidays/${id}`), onSuccess: () => { toast.success("Holiday deleted"); setDel(null); refresh(); }, onError: (e) => { toast.error(errMsg(e)); setDel(null); } });

  return (
    <Card>
      <CardHeader title="Holiday calendar" action={<div className="flex items-center gap-2"><Select aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-8 w-24">{[year - 1, year, year + 1].filter((v, i, a) => a.indexOf(v) === i).sort().map((y) => <option key={y}>{y}</option>)}</Select><Button size="sm" onClick={() => { setErrors({}); setEdit({ name: "", date: `${year}-01-01`, optional: false, locationId: "" }); }}><Plus className="h-4 w-4" aria-hidden />Add holiday</Button></div>} />
      <div className="p-5 pt-3">
        {q.isLoading ? <Skeleton className="h-40" /> : q.isError ? <ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /> : q.data!.items.length === 0 ? <EmptyState title={`No holidays in ${year}`} text="Add the first holiday for this year." /> : (
          <ul className="divide-y divide-line">
            {q.data!.items.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1"><p className="font-medium">{h.name}</p><p className="text-sm text-muted">{fmtDay(h.date)}{h.location ? ` · ${h.location}` : " · All locations"}</p></div>
                {h.optional ? <Badge tone="amber">Optional</Badge> : <Badge tone="green">Company</Badge>}
                <Button size="sm" variant="ghost" aria-label={`Edit ${h.name}`} onClick={() => { setErrors({}); setEdit({ id: h.id, name: h.name, date: h.date, optional: h.optional, locationId: h.locationId ?? "" }); }}><Pencil className="h-4 w-4" /></Button>
                <Button size="sm" variant="ghost" aria-label={`Delete ${h.name}`} onClick={() => setDel(h)}><Trash2 className="h-4 w-4 text-bad" /></Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit holiday" : "Add holiday"} footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} onClick={() => edit && save.mutate(edit)}>Save</Button></>}>
        {edit && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(edit); }}>
            <Field label="Name" required error={errors.name}><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={80} /></Field>
            <Field label="Date" required error={errors.date}><Input type="date" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></Field>
            <Field label="Applies to"><Select value={edit.locationId} onChange={(e) => setEdit({ ...edit, locationId: e.target.value })}><option value="">All locations</option>{locs.data?.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
            <Check label="Optional holiday (employees choose whether to take it)" checked={edit.optional} onChange={(v) => setEdit({ ...edit, optional: v })} />
          </form>
        )}
      </Modal>
      <Confirm open={!!del} onClose={() => setDel(null)} danger busy={remove.isPending} title="Delete this holiday?" text={del ? `${del.name} (${fmtDay(del.date)}) will be removed from every employee calendar. Leave day counts will include this date again.` : ""} onConfirm={() => del && remove.mutate(del.id)} />
    </Card>
  );
}

/* ---------------- balances ---------------- */
type Bal = { leaveTypeId: string; name: string; color: string; total: number; used: number; pending: number; available: number };
function BalancesTab() {
  const qc = useQueryClient();
  const [search, setSearch] = React.useState("");
  const [who, setWho] = React.useState<{ userId: string; name: string } | null>(null);
  const [year] = React.useState(Number(todayKey().slice(0, 4)));
  const term = useDebounced(search);
  const people = useQuery({ queryKey: ["people", "admin-pick", term], queryFn: () => api.get<{ items: { id: string; userId: string; name: string; designation: string; photoUrl: string }[] }>(`/api/people?size=6&q=${encodeURIComponent(term)}`), enabled: term.length >= 2 });
  const bal = useQuery({ queryKey: ["admin-balances", who?.userId, year], queryFn: () => api.get<{ name: string; items: Bal[] }>(`/api/admin/leave/balances?userId=${who!.userId}&year=${year}`), enabled: !!who });
  const [edit, setEdit] = React.useState<{ b: Bal; total: string; used: string; reason: string } | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () => api.put("/api/admin/leave/balances", { userId: who!.userId, leaveTypeId: edit!.b.leaveTypeId, year, total: Number(edit!.total), used: Number(edit!.used), reason: edit!.reason }),
    onSuccess: () => { toast.success("Balance adjusted"); setEdit(null); qc.invalidateQueries({ queryKey: ["admin-balances"] }); qc.invalidateQueries({ queryKey: ["leave-overview"] }); },
    onError: (e) => { setErrors(fieldsOf(e)); toast.error(errMsg(e)); },
  });

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <Field label="Find an employee" hint="Type at least two letters of their name.">
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name" className="pl-9" /></div>
        </Field>
        {term.length >= 2 && !who && (people.isLoading ? <Skeleton className="mt-3 h-12" /> : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">{people.data?.items.length ? people.data.items.map((p) => (
            <li key={p.id}><button onClick={() => { setWho({ userId: p.userId, name: p.name }); setSearch(""); }} className="flex w-full items-center gap-3 rounded-xl border border-line p-3 text-left hover:bg-surface2"><Avatar name={p.name} src={p.photoUrl} size={32} /><span><span className="block text-sm font-medium">{p.name}</span><span className="block text-xs text-muted">{p.designation}</span></span></button></li>
          )) : <li className="text-sm text-muted">No employee found.</li>}</ul>
        ))}
      </Card>
      {who && (
        <Card>
          <CardHeader title={`${who.name}: ${year} balances`} action={<Button size="sm" variant="ghost" onClick={() => setWho(null)}>Change employee</Button>} />
          <div className="p-5 pt-3">
            {bal.isLoading ? <Skeleton className="h-32" /> : bal.isError ? <ErrorState message={errMsg(bal.error)} onRetry={() => bal.refetch()} /> : (
              <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-muted"><tr><th className="py-2 font-medium">Type</th><th className="font-medium">Total</th><th className="font-medium">Used</th><th className="font-medium">Pending</th><th className="font-medium">Available</th><th /></tr></thead>
                <tbody className="divide-y divide-line">{bal.data!.items.map((b) => (
                  <tr key={b.leaveTypeId}><td className="py-3"><span className="flex items-center gap-2 font-medium"><span className="h-2.5 w-2.5 rounded-full" style={{ background: b.color }} aria-hidden />{b.name}</span></td><td>{b.total}</td><td>{b.used}</td><td>{b.pending}</td><td className="font-medium">{b.available}</td>
                    <td className="text-right"><Button size="sm" variant="ghost" onClick={() => { setErrors({}); setEdit({ b, total: String(b.total), used: String(b.used), reason: "" }); }}><Pencil className="h-4 w-4" aria-hidden />Adjust</Button></td></tr>
                ))}</tbody></table></div>
            )}
          </div>
        </Card>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Adjust ${edit.b.name}` : ""} footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save adjustment</Button></>}>
        {edit && (
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <Field label="Total days" required error={errors.total}><Input type="number" step="0.5" min={0} value={edit.total} onChange={(e) => setEdit({ ...edit, total: e.target.value })} /></Field>
            <Field label="Used days" error={errors.used}><Input type="number" step="0.5" min={0} value={edit.used} onChange={(e) => setEdit({ ...edit, used: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Reason for adjustment" required error={errors.reason} hint="Recorded in the audit log."><Input value={edit.reason} maxLength={200} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} /></Field></div>
          </form>
        )}
      </Modal>
    </div>
  );
}

/* ---------------- workflow ---------------- */
function WorkflowTab() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-wf"], queryFn: () => api.get<{ levels: number; autoApproveDays: number }>("/api/admin/leave/settings") });
  const [f, setF] = React.useState<{ levels: number; autoApproveDays: string } | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  React.useEffect(() => { if (q.data && !f) setF({ levels: q.data.levels, autoApproveDays: String(q.data.autoApproveDays) }); }, [q.data, f]);
  const save = useMutation({
    mutationFn: () => api.put("/api/admin/leave/settings", { levels: f!.levels, autoApproveDays: Number(f!.autoApproveDays) }),
    onSuccess: () => { toast.success("Workflow settings saved"); setErrors({}); qc.invalidateQueries({ queryKey: ["admin-wf"] }); qc.invalidateQueries({ queryKey: ["leave-overview"] }); },
    onError: (e) => { setErrors(fieldsOf(e)); toast.error(errMsg(e)); },
  });
  if (q.isError) return <Card><ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /></Card>;
  if (!f) return <Skeleton className="h-56 rounded-2xl" />;
  return (
    <Card className="max-w-2xl">
      <CardHeader title="Approval workflow" subtitle="Applies to every new leave request." />
      <form className="space-y-5 p-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Approval levels" hint="Two levels: the manager approves first, then HR gives the final approval.">
          <Select value={f.levels} onChange={(e) => setF({ ...f, levels: Number(e.target.value) })}><option value={1}>1 level: reporting manager</option><option value={2}>2 levels: manager, then HR</option></Select>
        </Field>
        <Field label="Auto-approve up to (days)" error={errors.autoApproveDays} hint="Requests this short are approved instantly when no document is needed. Use 0 to switch auto-approval off.">
          <Input type="number" min={0} max={30} step="0.5" value={f.autoApproveDays} onChange={(e) => setF({ ...f, autoApproveDays: e.target.value })} />
        </Field>
        <div className="flex justify-end"><Button type="submit" loading={save.isPending}><Save className="h-4 w-4" aria-hidden />Save settings</Button></div>
      </form>
    </Card>
  );
}

export function AdminLeaveView() {
  const [tab, setTab] = React.useState<Tab>("types");
  return (
    <div>
      <PageHeader title="Leave policy and workflows" subtitle="Leave types, the holiday calendar, employee balances and approval rules. Every change is recorded in the audit log." />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: "types", label: "Leave types" }, { id: "holidays", label: "Holidays" }, { id: "balances", label: "Employee balances" }, { id: "workflow", label: "Approval workflow" }]} />
      <div className="mt-6">{tab === "types" ? <TypesTab /> : tab === "holidays" ? <HolidaysAdmin /> : tab === "balances" ? <BalancesTab /> : <WorkflowTab />}</div>
    </div>
  );
}
