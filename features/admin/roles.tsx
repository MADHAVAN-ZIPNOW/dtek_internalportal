"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Info, Plus, X } from "lucide-react";
import { Avatar, Badge, Button, Card, CardHeader, Confirm, EmptyState, ErrorState, Field, Modal, PageHeader, Select, Skeleton, Tabs } from "@/components/ui";
import { api } from "@/lib/client";
import { ROLE_LABEL, type RoleKey } from "@/lib/rbac";

type RoleRow = { key: RoleKey; name: string; description: string; permissions: string[]; inSync: boolean; users: { id: string; name: string; email: string; status: string }[] };
type Data = { permissions: { key: string; label: string }[]; roles: RoleRow[]; people: { id: string; name: string; email: string; roles: RoleKey[] }[] };

export function RolesAdmin() {
  const qc = useQueryClient();
  const [tab, setTab] = React.useState<"matrix" | "assignments">("matrix");
  const q = useQuery({ queryKey: ["admin-roles"], queryFn: () => api.get<Data>("/api/admin/roles") });
  const [adding, setAdding] = React.useState<RoleKey | null>(null);
  const [removing, setRemoving] = React.useState<{ role: RoleKey; user: { id: string; name: string } } | null>(null);
  const change = useMutation({
    mutationFn: (v: { userId: string; role: RoleKey; action: "add" | "remove" }) => api.post("/api/admin/roles/assign", v),
    onSuccess: (_, v) => { toast.success(v.action === "add" ? "Role added." : "Role removed."); setAdding(null); setRemoving(null); qc.invalidateQueries({ queryKey: ["admin-roles"] }); qc.invalidateQueries({ queryKey: ["admin-employees"] }); },
    onError: (e: Error) => { toast.error(e.message); setRemoving(null); },
  });
  const d = q.data;
  return (
    <div>
      <PageHeader title="Roles & permissions" subtitle="Who can do what across the portal." />
      <div className="mb-5 flex items-start gap-2 rounded-xl border border-line bg-surface p-3 text-sm text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
        <p>The permission matrix is read-only. Permissions are defined in code (<code className="text-xs">lib/rbac.ts</code>) so page, menu and API enforcement always stay consistent. Assigning roles to people is done here and takes effect the next time they sign in.</p>
      </div>
      <Tabs tabs={[{ id: "matrix", label: "Permission matrix" }, { id: "assignments", label: "Role assignments" }]} value={tab} onChange={setTab} />
      <div className="mt-5">
        {q.error ? <Card><ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /></Card> : !d ? <Card className="space-y-3 p-5">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-8" />)}</Card> : tab === "matrix" ? (
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="border-b border-line bg-surface2/60 text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3 font-medium">Permission</th>
                {d.roles.map((r) => <th key={r.key} className="px-3 py-3 text-center font-medium">{ROLE_LABEL[r.key]}<span className="block text-[10px] normal-case opacity-70">{r.users.length} {r.users.length === 1 ? "person" : "people"}</span></th>)}
              </tr></thead>
              <tbody>
                {d.permissions.map((p) => (
                  <tr key={p.key} className="border-b border-line last:border-0 hover:bg-surface2/40">
                    <td className="px-4 py-2.5"><p className="font-medium">{p.label}</p><code className="text-xs text-muted">{p.key}</code></td>
                    {d.roles.map((r) => <td key={r.key} className="px-3 py-2.5 text-center">{r.permissions.includes(p.key) ? <Check className="mx-auto h-4 w-4 text-ok" aria-label="Allowed" /> : <span className="text-muted" aria-label="Not allowed">–</span>}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {d.roles.some((r) => !r.inSync) && <p className="border-t border-line px-4 py-3 text-xs text-muted">Some role rows in the database differ from the code definition. The code definition is what is enforced.</p>}
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {d.roles.map((r) => (
              <Card key={r.key}>
                <CardHeader title={<span className="flex items-center gap-2">{r.name} <Badge>{r.users.length}</Badge></span>} subtitle={r.description || undefined}
                  action={r.key !== "EMPLOYEE" && <Button size="sm" variant="secondary" onClick={() => setAdding(r.key)}><Plus className="h-4 w-4" />Add person</Button>} />
                <ul className="mt-3 max-h-72 divide-y divide-line overflow-y-auto">
                  {r.users.length === 0 && <li><EmptyState title="Nobody holds this role" /></li>}
                  {r.users.map((u) => (
                    <li key={u.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5"><Avatar name={u.name} size={30} /><div className="min-w-0"><p className="truncate text-sm font-medium">{u.name}{u.status === "INACTIVE" && <span className="ml-1.5 text-xs text-muted">(inactive)</span>}</p><p className="truncate text-xs text-muted">{u.email}</p></div></div>
                      {r.key !== "EMPLOYEE" && <Button size="icon" variant="ghost" aria-label={`Remove ${r.name} from ${u.name}`} onClick={() => setRemoving({ role: r.key, user: u })}><X className="h-4 w-4" /></Button>}
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )}
      </div>
      {adding && d && <AddModal role={adding} data={d} busy={change.isPending} onClose={() => setAdding(null)} onSubmit={(userId) => change.mutate({ userId, role: adding, action: "add" })} />}
      <Confirm open={!!removing} danger busy={change.isPending} onClose={() => setRemoving(null)} onConfirm={() => removing && change.mutate({ userId: removing.user.id, role: removing.role, action: "remove" })}
        title={`Remove ${removing ? ROLE_LABEL[removing.role] : ""} role?`} text={`${removing?.user.name ?? "This person"} will lose this role's permissions. This is recorded in the audit log.`} />
    </div>
  );
}

function AddModal({ role, data, busy, onClose, onSubmit }: { role: RoleKey; data: Data; busy: boolean; onClose: () => void; onSubmit: (userId: string) => void }) {
  const [id, setId] = React.useState("");
  const [err, setErr] = React.useState("");
  const options = data.people.filter((p) => !p.roles.includes(role));
  return (
    <Modal open onClose={onClose} title={`Add ${ROLE_LABEL[role]}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="role-form" loading={busy}>Add role</Button></>}>
      <form id="role-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!id) return setErr("Choose a person."); onSubmit(id); }}>
        <Field label="Person" error={err} required><Select value={id} onChange={(e) => { setId(e.target.value); setErr(""); }}><option value="">Select…</option>{options.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.email})</option>)}</Select></Field>
      </form>
    </Modal>
  );
}
