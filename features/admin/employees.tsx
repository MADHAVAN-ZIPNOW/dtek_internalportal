"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRightLeft, Copy, Pencil, Plus, Trash2, Upload, UserCheck, UserX } from "lucide-react";
import { Avatar, Badge, Button, Card, Confirm, Drawer, Field, Input, Modal, PageHeader, Select, Skeleton, StatusBadge, label } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api, ApiError } from "@/lib/client";
import { useUser } from "@/components/providers";
import { ROLE_LABEL, type RoleKey } from "@/lib/rbac";
import { fmtDate, fmtDateTime, timeAgo } from "@/lib/utils";

export type Employee = {
  id: string; name: string; email: string; status: string; lastLoginAt: string | null; roles: RoleKey[]; code: string; phone: string; joinedOn: string | null; isRemote: boolean;
  departmentId: string; department: string; designationId: string; designation: string; locationId: string; location: string; managerId: string; manager: string;
};
type Detail = Employee & { reports: { id: string; name: string; designation: string }[]; leave: { type: string; total: number; used: number }[]; history: { id: string; action: string; detail: string; at: string; actor: string }[] };
type Org = { departments: { id: string; name: string }[]; designations: { id: string; title: string }[]; locations: { id: string; name: string }[]; people: { id: string; name: string }[] };
const ALL_ROLES: RoleKey[] = ["EMPLOYEE", "MANAGER", "HR_ADMIN", "IT_ADMIN", "FINANCE_ADMIN", "SUPER_ADMIN"];
const PRIVILEGED: RoleKey[] = ["SUPER_ADMIN", "HR_ADMIN", "IT_ADMIN", "FINANCE_ADMIN"];

function useOrg() {
  return useQuery({ queryKey: ["admin-org"], queryFn: () => api.get<Org>("/api/admin/org") });
}
const fieldErrors = (e: unknown) => (e instanceof ApiError ? e.fields ?? { _: e.message } : { _: "Something went wrong." });

export function EmployeesAdmin() {
  const qc = useQueryClient();
  const me = useUser();
  const list = useQuery({ queryKey: ["admin-employees"], queryFn: () => api.get<{ items: Employee[] }>("/api/admin/employees") });
  const org = useOrg();
  const [form, setForm] = React.useState<{ mode: "create" } | { mode: "edit"; emp: Employee } | null>(null);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [cred, setCred] = React.useState<{ name: string; email: string; password: string } | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-employees"] }); qc.invalidateQueries({ queryKey: ["admin-employee"] }); qc.invalidateQueries({ queryKey: ["admin-org"] }); };

  const columns: Column<Employee>[] = [
    { key: "name", header: "Employee", sortValue: (r) => r.name, csv: (r) => r.name, cell: (r) => (
      <div className="flex items-center gap-3"><Avatar name={r.name} size={34} /><div className="min-w-0"><p className="truncate font-medium">{r.name}</p><p className="truncate text-xs text-muted">{r.email}</p></div></div>
    ) },
    { key: "code", header: "ID", sortValue: (r) => r.code, hideOnMobile: true },
    { key: "department", header: "Department", sortValue: (r) => r.department, hideOnMobile: true },
    { key: "designation", header: "Designation", sortValue: (r) => r.designation, hideOnMobile: true },
    { key: "location", header: "Location", sortValue: (r) => r.location, hideOnMobile: true },
    { key: "roles", header: "Roles", csv: (r) => r.roles.join(" "), cell: (r) => <div className="flex flex-wrap gap-1">{r.roles.filter((x) => x !== "EMPLOYEE").map((x) => <Badge key={x} tone="brand">{ROLE_LABEL[x]}</Badge>)}{r.roles.length === 1 && <span className="text-xs text-muted">Employee</span>}</div> },
    { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusBadge status={r.status} />, csv: (r) => r.status },
    { key: "joinedOn", header: "Joined", sortValue: (r) => r.joinedOn ?? "", cell: (r) => (r.joinedOn ? fmtDate(r.joinedOn) : ""), csv: (r) => (r.joinedOn ?? "").slice(0, 10), hideOnMobile: true },
  ];
  const opts = (xs: { id: string; name?: string; title?: string }[] | undefined) => (xs ?? []).map((x) => ({ value: x.id, label: (x.name ?? x.title)! }));

  return (
    <div>
      <PageHeader title="Employees" subtitle="Create, edit, transfer and deactivate people. Every change is recorded in the audit log."
        actions={<>
          <Button variant="secondary" onClick={() => setImporting(true)}><Upload className="h-4 w-4" />Import CSV</Button>
          <Button onClick={() => setForm({ mode: "create" })}><Plus className="h-4 w-4" />Add employee</Button>
        </>} />
      <DataTable<Employee>
        rows={list.data?.items} columns={columns} loading={list.isLoading} error={list.error ? (list.error as Error).message : null} onRetry={() => list.refetch()}
        searchText={(r) => `${r.name} ${r.email} ${r.code} ${r.designation} ${r.department}`} exportName="employees" pageSize={12} onRowClick={(r) => setOpenId(r.id)}
        filters={[
          { label: "Department", options: opts(org.data?.departments), test: (r, v) => r.departmentId === v },
          { label: "Location", options: opts(org.data?.locations), test: (r, v) => r.locationId === v },
          { label: "Status", options: ["ACTIVE", "ON_NOTICE", "INACTIVE"].map((s) => ({ value: s, label: label(s) })), test: (r, v) => r.status === v },
          { label: "Role", options: ALL_ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] })), test: (r, v) => r.roles.includes(v as RoleKey) },
        ]}
        empty={{ title: "No employees yet", text: "Add your first employee or import a CSV.", action: <Button onClick={() => setForm({ mode: "create" })}>Add employee</Button> }}
      />

      {form && org.data && (
        <EmployeeForm org={org.data} state={form} meRoles={me.roles} people={list.data?.items ?? []} onClose={() => setForm(null)}
          onDone={(c) => { setForm(null); refresh(); if (c) setCred(c); }} />
      )}
      {openId && <DetailDrawer id={openId} org={org.data} meId={me.uid} meRoles={me.roles} people={list.data?.items ?? []} onClose={() => setOpenId(null)} onChanged={refresh}
        onEdit={(e) => { setOpenId(null); setForm({ mode: "edit", emp: e }); }} />}
      {importing && <ImportModal onClose={() => setImporting(false)} onDone={refresh} />}
      {cred && <CredentialModal cred={cred} onClose={() => setCred(null)} />}
    </div>
  );
}

/* ---------- temp password, shown once ---------- */
function CredentialModal({ cred, onClose }: { cred: { name: string; email: string; password: string }; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title="Employee created" footer={<Button onClick={onClose}>Done</Button>}>
      <p className="text-sm text-muted">Share this temporary password with <b className="text-ink">{cred.name}</b> through a secure channel. <b className="text-ink">It is shown only once</b> and cannot be retrieved later.</p>
      <div className="mt-4 rounded-xl border border-line bg-surface2 p-4">
        <p className="text-xs text-muted">Sign-in email</p><p className="text-sm font-medium">{cred.email}</p>
        <p className="mt-3 text-xs text-muted">Temporary password</p>
        <div className="flex items-center justify-between gap-2"><code className="select-all font-mono text-base">{cred.password}</code>
          <Button size="sm" variant="secondary" onClick={() => navigator.clipboard?.writeText(cred.password).then(() => toast.success("Copied."), () => toast.error("Copy failed."))}><Copy className="h-4 w-4" />Copy</Button></div>
      </div>
    </Modal>
  );
}

/* ---------- create / edit ---------- */
function EmployeeForm({ org, state, meRoles, people, onClose, onDone }: {
  org: Org; state: { mode: "create" } | { mode: "edit"; emp: Employee }; meRoles: RoleKey[]; people: Employee[];
  onClose: () => void; onDone: (cred?: { name: string; email: string; password: string }) => void;
}) {
  const emp = state.mode === "edit" ? state.emp : null;
  const isSuper = meRoles.includes("SUPER_ADMIN");
  const [f, setF] = React.useState({
    name: emp?.name ?? "", email: emp?.email ?? "", departmentId: emp?.departmentId ?? "", designationId: emp?.designationId ?? "", locationId: emp?.locationId ?? "",
    managerId: emp?.managerId ?? "", joinedOn: (emp?.joinedOn ?? new Date().toISOString()).slice(0, 10), phone: emp?.phone ?? "", roles: (emp?.roles ?? ["EMPLOYEE"]) as RoleKey[],
  });
  const [err, setErr] = React.useState<Record<string, string>>({});
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));
  const save = useMutation({
    mutationFn: async () => {
      const common = { name: f.name, departmentId: f.departmentId, designationId: f.designationId, locationId: f.locationId, managerId: f.managerId || null, joinedOn: f.joinedOn || undefined, phone: f.phone };
      if (emp) return api.patch(`/api/admin/employees/${emp.id}`, common);
      return api.post<{ tempPassword: string }>("/api/admin/employees", { ...common, email: f.email, roles: f.roles });
    },
    onSuccess: (r) => { toast.success(emp ? "Employee updated." : "Employee created."); onDone(emp ? undefined : { name: f.name, email: f.email, password: (r as { tempPassword: string }).tempPassword }); },
    onError: (e) => setErr(fieldErrors(e)),
  });
  const submit = (e: React.FormEvent) => { e.preventDefault(); setErr({}); const m: Record<string, string> = {};
    if (f.name.trim().length < 2) m.name = "Enter the full name.";
    if (!emp && !/^\S+@\S+\.\S+$/.test(f.email)) m.email = "Enter a valid email.";
    if (!f.departmentId) m.departmentId = "Choose a department."; if (!f.designationId) m.designationId = "Choose a designation."; if (!f.locationId) m.locationId = "Choose a location.";
    if (Object.keys(m).length) return setErr(m);
    save.mutate(); };

  return (
    <Modal open onClose={onClose} wide title={emp ? `Edit ${emp.name}` : "Add employee"}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="emp-form" loading={save.isPending}>{emp ? "Save changes" : "Create employee"}</Button></>}>
      <form id="emp-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" error={err.name} required><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Work email" error={err.email} required hint={emp ? "Email cannot be changed here." : undefined}><Input type="email" value={f.email} disabled={!!emp} onChange={(e) => set("email", e.target.value)} /></Field>
        <Field label="Department" error={err.departmentId} required><Select value={f.departmentId} onChange={(e) => set("departmentId", e.target.value)}><option value="">Select…</option>{org.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label="Designation" error={err.designationId} required><Select value={f.designationId} onChange={(e) => set("designationId", e.target.value)}><option value="">Select…</option>{org.designations.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</Select></Field>
        <Field label="Location" error={err.locationId} required><Select value={f.locationId} onChange={(e) => set("locationId", e.target.value)}><option value="">Select…</option>{org.locations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label="Reporting manager" error={err.managerId}><Select value={f.managerId} onChange={(e) => set("managerId", e.target.value)}><option value="">No manager</option>{people.filter((p) => p.id !== emp?.id && p.status !== "INACTIVE").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Joined on" error={err.joinedOn}><Input type="date" value={f.joinedOn} onChange={(e) => set("joinedOn", e.target.value)} /></Field>
        <Field label="Phone" error={err.phone}><Input value={f.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
        {!emp && (
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-sm font-medium">Roles</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {ALL_ROLES.map((r) => {
                const locked = r === "EMPLOYEE" || (!isSuper && PRIVILEGED.includes(r));
                return (
                  <label key={r} className="flex items-center gap-2 text-sm" title={locked && r !== "EMPLOYEE" ? "Only a Super Admin can grant this role" : undefined}>
                    <input type="checkbox" checked={f.roles.includes(r)} disabled={locked} onChange={(e) => setF((p) => ({ ...p, roles: e.target.checked ? [...p.roles, r] : p.roles.filter((x) => x !== r) }))} />{ROLE_LABEL[r]}
                  </label>
                );
              })}
            </div>
            {err.roles && <p role="alert" className="mt-1 text-xs text-bad">{err.roles}</p>}
            <p className="mt-1.5 text-xs text-muted">A temporary password is generated and shown once after you save. Leave balances for this year are created automatically.</p>
          </fieldset>
        )}
        {err._ && <p role="alert" className="text-sm text-bad sm:col-span-2">{err._}</p>}
      </form>
    </Modal>
  );
}

/* ---------- detail drawer ---------- */
function DetailDrawer({ id, org, meId, meRoles, people, onClose, onChanged, onEdit }: {
  id: string; org?: Org; meId: string; meRoles: RoleKey[]; people: Employee[]; onClose: () => void; onChanged: () => void; onEdit: (e: Employee) => void;
}) {
  const qc = useQueryClient();
  const isSuper = meRoles.includes("SUPER_ADMIN");
  const q = useQuery({ queryKey: ["admin-employee", id], queryFn: () => api.get<Detail>(`/api/admin/employees/${id}`) });
  const [confirm, setConfirm] = React.useState<null | "INACTIVE" | "ACTIVE" | "ON_NOTICE">(null);
  const [transfer, setTransfer] = React.useState(false);
  const [del, setDel] = React.useState(false);
  const done = () => { qc.invalidateQueries({ queryKey: ["admin-employee", id] }); onChanged(); };
  const status = useMutation({ mutationFn: (s: string) => api.post(`/api/admin/employees/${id}/status`, { status: s }), onSuccess: () => { toast.success("Status updated."); setConfirm(null); done(); }, onError: (e: Error) => { toast.error(e.message); setConfirm(null); } });
  const role = useMutation({ mutationFn: (v: { role: RoleKey; action: "add" | "remove" }) => api.post(`/api/admin/employees/${id}/roles`, v), onSuccess: () => { toast.success("Role updated."); done(); }, onError: (e: Error) => toast.error(e.message) });
  const e = q.data;
  const copy: Record<string, string> = { INACTIVE: "They will no longer be able to sign in. You can reactivate them at any time.", ACTIVE: "They will be able to sign in again.", ON_NOTICE: "They stay active and are marked as serving notice." };

  return (
    <Drawer open onClose={onClose} title="Employee details"
      footer={e && <>
        <Button variant="secondary" onClick={() => onEdit(e)}><Pencil className="h-4 w-4" />Edit</Button>
        <Button variant="secondary" onClick={() => setTransfer(true)}><ArrowRightLeft className="h-4 w-4" />Transfer</Button>
        {e.status === "INACTIVE" ? <Button onClick={() => setConfirm("ACTIVE")}><UserCheck className="h-4 w-4" />Reactivate</Button>
          : <>{e.status === "ACTIVE" && <Button variant="secondary" onClick={() => setConfirm("ON_NOTICE")}>Mark on notice</Button>}{e.status === "ON_NOTICE" && <Button variant="secondary" onClick={() => setConfirm("ACTIVE")}>Mark active</Button>}
            <Button variant="danger" disabled={e.id === meId} title={e.id === meId ? "You cannot deactivate yourself" : undefined} onClick={() => setConfirm("INACTIVE")}><UserX className="h-4 w-4" />Deactivate</Button></>}
        {isSuper && e.id !== meId && !e.roles.includes("SUPER_ADMIN") && <Button variant="danger" onClick={() => setDel(true)}><Trash2 className="h-4 w-4" />Delete permanently</Button>}
      </>}>
      {q.error ? <p role="alert" className="text-sm text-bad">{(q.error as Error).message}</p> : !e ? <div className="space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-8" />)}</div> : (
        <div className="space-y-6">
          <div className="flex items-center gap-4"><Avatar name={e.name} size={60} />
            <div><h3 className="text-lg font-semibold">{e.name}</h3><p className="text-sm text-muted">{e.designation} · {e.department}</p><div className="mt-1 flex items-center gap-2"><StatusBadge status={e.status} /><span className="text-xs text-muted">{e.code}</span></div></div></div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {[["Email", e.email], ["Phone", e.phone || "Not set"], ["Location", e.location], ["Manager", e.manager || "None"], ["Joined", e.joinedOn ? fmtDate(e.joinedOn) : ""], ["Last sign-in", e.lastLoginAt ? timeAgo(e.lastLoginAt) : "Never"]].map(([k, v]) => (
              <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="break-words font-medium">{v}</dd></div>
            ))}
          </dl>
          <section>
            <h4 className="mb-2 text-sm font-semibold">Roles</h4>
            <div className="flex flex-wrap gap-2">
              {ALL_ROLES.map((r) => {
                const has = e.roles.includes(r);
                const locked = r === "EMPLOYEE" || (!isSuper && PRIVILEGED.includes(r));
                return (
                  <button key={r} disabled={locked || role.isPending} aria-pressed={has} title={locked && r !== "EMPLOYEE" ? "Only a Super Admin can change this role" : has ? "Click to remove" : "Click to add"}
                    onClick={() => role.mutate({ role: r, action: has ? "remove" : "add" })}
                    className={`rounded-full border px-3 py-1 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${has ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:text-ink"}`}>{ROLE_LABEL[r]}</button>
                );
              })}
            </div>
          </section>
          {e.leave.length > 0 && <section><h4 className="mb-2 text-sm font-semibold">Leave balance ({new Date().getFullYear()})</h4>
            <div className="grid grid-cols-2 gap-2">{e.leave.map((b) => <Card key={b.type} className="px-3 py-2 shadow-none"><p className="text-xs text-muted">{b.type}</p><p className="text-sm font-medium">{b.total - b.used} left of {b.total}</p></Card>)}</div></section>}
          {e.reports.length > 0 && <section><h4 className="mb-2 text-sm font-semibold">Direct reports ({e.reports.length})</h4>
            <ul className="space-y-1.5">{e.reports.map((r) => <li key={r.id} className="flex items-center gap-2 text-sm"><Avatar name={r.name} size={26} />{r.name}<span className="text-muted">· {r.designation}</span></li>)}</ul></section>}
          <section><h4 className="mb-2 text-sm font-semibold">Recent changes</h4>
            {e.history.length === 0 ? <p className="text-sm text-muted">No recorded changes yet.</p> : <ul className="space-y-2">{e.history.map((h) => <li key={h.id} className="text-sm"><Badge>{h.action}</Badge> <span className="text-muted">{h.detail}</span><p className="text-xs text-muted">{h.actor} · {fmtDateTime(h.at)}</p></li>)}</ul>}</section>
        </div>
      )}
      <Confirm open={!!confirm} onClose={() => setConfirm(null)} busy={status.isPending} danger={confirm === "INACTIVE"} onConfirm={() => confirm && status.mutate(confirm)}
        title={confirm === "INACTIVE" ? "Deactivate this employee?" : confirm === "ON_NOTICE" ? "Mark as on notice?" : "Reactivate this employee?"} text={confirm ? copy[confirm]! : ""} />
      {del && e && <DeleteModal emp={e} onClose={() => setDel(false)} onDone={() => { setDel(false); onChanged(); onClose(); }} />}
      {transfer && e && org && <TransferModal emp={e} org={org} people={people} onClose={() => setTransfer(false)} onDone={() => { setTransfer(false); done(); }} />}
    </Drawer>
  );
}

function DeleteModal({ emp, onClose, onDone }: { emp: Detail; onClose: () => void; onDone: () => void }) {
  const [typed, setTyped] = React.useState("");
  const [err, setErr] = React.useState("");
  const m = useMutation({ mutationFn: () => api.post(`/api/admin/employees/${emp.id}/delete`, { confirm: typed }), onSuccess: () => { toast.success(`${emp.name} was deleted.`); onDone(); }, onError: (e) => setErr(e instanceof ApiError ? (e.fields?.confirm ?? e.message) : "Something went wrong.") });
  const match = typed.trim().toLowerCase() === emp.email.toLowerCase();
  return (
    <Modal open onClose={onClose} title={`Delete ${emp.name} permanently?`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" type="submit" form="del-form" loading={m.isPending} disabled={!match}>Delete permanently</Button></>}>
      <form id="del-form" noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); setErr(""); if (match) m.mutate(); }}>
        <p className="text-sm text-muted">This removes the account and its leave, attendance, payslips, notifications and the tickets and requests they raised. It cannot be undone. Use <b className="text-ink">Deactivate</b> instead if you only want to stop them signing in.</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Announcements and documents they wrote move to you.</li>
          <li>Their direct reports are left without a manager.</li>
          <li>Their past entries in the audit log stay, and this deletion is recorded.</li>
        </ul>
        <Field label={`Type ${emp.email} to confirm`} error={err}><Input value={typed} onChange={(e) => { setTyped(e.target.value); setErr(""); }} autoComplete="off" /></Field>
      </form>
    </Modal>
  );
}

function TransferModal({ emp, org, people, onClose, onDone }: { emp: Detail; org: Org; people: Employee[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = React.useState({ departmentId: emp.departmentId, locationId: emp.locationId, managerId: emp.managerId, note: "" });
  const [err, setErr] = React.useState<Record<string, string>>({});
  const m = useMutation({ mutationFn: () => api.post(`/api/admin/employees/${emp.id}/transfer`, { ...f, managerId: f.managerId || null }), onSuccess: () => { toast.success("Transfer recorded."); onDone(); }, onError: (e) => setErr(fieldErrors(e)) });
  return (
    <Modal open onClose={onClose} title={`Transfer ${emp.name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="tr-form" loading={m.isPending}>Transfer</Button></>}>
      <form id="tr-form" noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); setErr({}); if (f.note.trim().length < 3) return setErr({ note: "Add a short note, for example the effective date and reason." }); m.mutate(); }}>
        <Field label="Department" error={err.departmentId}><Select value={f.departmentId} onChange={(e) => setF({ ...f, departmentId: e.target.value })}>{org.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label="Location" error={err.locationId}><Select value={f.locationId} onChange={(e) => setF({ ...f, locationId: e.target.value })}>{org.locations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label="Reporting manager" error={err.managerId}><Select value={f.managerId} onChange={(e) => setF({ ...f, managerId: e.target.value })}><option value="">No manager</option>{people.filter((p) => p.id !== emp.id && p.status !== "INACTIVE").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Effective note" error={err.note} required hint="Saved in the audit log and sent to the employee."><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Effective 1 Jan, moving to the platform team" /></Field>
        {err._ && <p role="alert" className="text-sm text-bad">{err._}</p>}
      </form>
    </Modal>
  );
}

/* ---------- bulk import ---------- */
const COLS = ["name", "email", "department", "designation", "location", "manager_email", "role", "joined_on"] as const;
type ImportRow = Record<(typeof COLS)[number], string>;
type Result = { dryRun: boolean; valid: number; errors: { row: number; email: string; errors: string[] }[]; created: { row: number; email: string; tempPassword: string }[] };

/** Small RFC-4180 style parser: quoted fields, escaped quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cur = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

function ImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = React.useState<ImportRow[]>([]);
  const [fileName, setFileName] = React.useState("");
  const [parseErr, setParseErr] = React.useState("");
  const [preview, setPreview] = React.useState<Result | null>(null);
  const [result, setResult] = React.useState<Result | null>(null);
  const run = useMutation({
    mutationFn: (v: { dryRun: boolean; rows: ImportRow[] }) => api.post<Result>("/api/admin/employees/import", v),
    onSuccess: (r) => { if (r.dryRun) setPreview(r); else { setResult(r); onDone(); toast.success(`${r.created.length} employee${r.created.length === 1 ? "" : "s"} imported.`); } },
    onError: (e: Error) => setParseErr(e.message),
  });

  const onFile = async (file: File | undefined) => {
    setParseErr(""); setPreview(null); setRows([]);
    if (!file) return;
    setFileName(file.name);
    if (!/\.csv$/i.test(file.name)) return setParseErr("Choose a .csv file.");
    if (file.size > 2 * 1024 * 1024) return setParseErr("The file is too large for an import (2 MB max).");
    const parsed = parseCsv((await file.text()).replace(/^﻿/, ""));
    if (parsed.length < 2) return setParseErr("The file needs a header row and at least one data row.");
    const head = parsed[0]!.map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, "_"));
    const missing = ["name", "email", "department", "designation", "location"].filter((c) => !head.includes(c));
    if (missing.length) return setParseErr(`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Expected: ${COLS.join(", ")}.`);
    if (parsed.length - 1 > 500) return setParseErr("Import up to 500 rows at a time.");
    const data = parsed.slice(1).map((r) => Object.fromEntries(COLS.map((c) => [c, (r[head.indexOf(c)] ?? "").trim()])) as ImportRow);
    setRows(data);
    run.mutate({ dryRun: true, rows: data });
  };
  const errByRow = new Map((preview?.errors ?? []).map((e) => [e.row, e.errors]));
  const download = () => {
    if (!result) return;
    const csv = ["email,temporary_password", ...result.created.map((c) => `${c.email},${c.tempPassword}`)].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "new-employee-passwords.csv"; a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <Modal open onClose={onClose} wide title="Import employees from CSV"
      footer={result ? <Button onClick={onClose}>Close</Button> : <><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!preview || preview.valid === 0} loading={run.isPending && !!preview} onClick={() => run.mutate({ dryRun: false, rows })}>{preview ? `Import ${preview.valid} valid row${preview.valid === 1 ? "" : "s"}` : "Import"}</Button></>}>
      {result ? (
        <div className="space-y-4">
          <p className="text-sm"><b>{result.created.length}</b> employee{result.created.length === 1 ? "" : "s"} created{result.errors.length ? `, ${result.errors.length} row${result.errors.length === 1 ? "" : "s"} skipped` : ""}.</p>
          <div className="rounded-xl border border-line bg-surface2 p-3 text-sm"><p className="font-medium">Temporary passwords are shown only once.</p><p className="mt-1 text-muted">Download them now and share each one securely with its owner.</p>
            <Button className="mt-3" variant="secondary" onClick={download} disabled={!result.created.length}>Download passwords (CSV)</Button></div>
          {result.errors.length > 0 && <ul className="space-y-1 text-sm text-bad">{result.errors.map((e) => <li key={e.row}>Row {e.row} ({e.email || "no email"}): {e.errors.join("; ")}</li>)}</ul>}
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <p className="text-sm text-muted">Columns: <code className="text-xs">{COLS.join(", ")}</code>. Department, designation and location must match existing names. Roles: employee, manager, hr_admin, it_admin, super_admin (only a Super Admin can import the last three).</p>
            <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line px-4 py-4 text-sm hover:bg-surface2">
              <Upload className="h-5 w-5 text-muted" /><span>{fileName || "Choose a CSV file"}</span>
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} aria-label="CSV file" />
            </label>
            {parseErr && <p role="alert" className="mt-2 text-sm text-bad">{parseErr}</p>}
          </div>
          {run.isPending && !preview && <Skeleton className="h-24" />}
          {preview && (
            <div>
              <p className="mb-2 text-sm"><Badge tone="green">{preview.valid} valid</Badge> <Badge tone={preview.errors.length ? "red" : "gray"}>{preview.errors.length} with errors</Badge> <span className="text-muted">Rows with errors are skipped.</span></p>
              <div className="max-h-72 overflow-auto rounded-xl border border-line">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-surface2 text-left text-muted"><tr><th className="px-2 py-2">#</th>{COLS.map((c) => <th key={c} className="px-2 py-2 font-medium">{c}</th>)}<th className="px-2 py-2">Check</th></tr></thead>
                  <tbody>{rows.slice(0, 200).map((r, i) => { const e = errByRow.get(i + 1); return (
                    <tr key={i} className={`border-t border-line align-top ${e ? "bg-red-500/5" : ""}`}><td className="px-2 py-1.5 text-muted">{i + 1}</td>{COLS.map((c) => <td key={c} className="max-w-[140px] truncate px-2 py-1.5">{r[c]}</td>)}
                      <td className={`px-2 py-1.5 ${e ? "text-bad" : "text-ok"}`}>{e ? e.join("; ") : "OK"}</td></tr>); })}</tbody>
                </table>
              </div>
              {rows.length > 200 && <p className="mt-1 text-xs text-muted">Showing the first 200 rows. All {rows.length} rows are validated.</p>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
