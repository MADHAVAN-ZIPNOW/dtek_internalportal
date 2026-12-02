"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Plus, Undo2, X, UserPlus, Pencil, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardHeader, Confirm, Drawer, Field, Input, Modal, Select, Skeleton, label } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api, ApiError } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { errMsg } from "@/features/hr-requests/work-item";
import type { AssetRow } from "./shared";

type Person = { id: string; name: string };
type Pending = { id: string; kind: "REQUEST" | "RETURN"; requestedOn: string; user: Person; asset: { id: string; tag: string; name: string; type: string } };
type History = { asset: AssetRow; history: { id: string; user: string; assignedOn: string; returnedOn: string | null; status: string; requested: boolean }[] };
const LIST = "/api/admin/it/assets";
const STATUSES = ["IN_STOCK", "ASSIGNED", "REPAIR", "RETIRED"];
const day = (d?: string) => (d ? new Date(d).toISOString().slice(0, 10) : "");
const tone = (s: string) => ({ IN_STOCK: "green", ASSIGNED: "brand", REPAIR: "amber", RETIRED: "gray" } as const)[s as "IN_STOCK"] ?? "gray";

function AssetForm({ asset, onClose }: { asset: AssetRow | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = React.useState({ tag: asset?.tag ?? "", name: asset?.name ?? "", type: asset?.type ?? "Laptop", serial: asset?.serial ?? "", status: asset?.status ?? "IN_STOCK", purchasedOn: day(asset?.purchasedOn) || day(new Date().toISOString()), warrantyEnds: day(asset?.warrantyEnds) });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const set = (k: string, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };
  const m = useMutation({
    mutationFn: () => (asset ? api.patch(`${LIST}/${asset.id}`, v) : api.post(LIST, v)),
    onSuccess: () => { toast.success(asset ? "Asset updated" : "Asset added"); qc.invalidateQueries({ queryKey: [LIST] }); onClose(); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errMsg(e)); },
  });
  const submit = () => {
    const er: Record<string, string> = {};
    if (v.tag.trim().length < 3) er.tag = "Asset tag is required";
    if (v.name.trim().length < 2) er.name = "Name is required";
    if (!v.purchasedOn) er.purchasedOn = "Enter a valid date";
    if (!v.warrantyEnds) er.warrantyEnds = "Enter a valid date";
    setErrors(er);
    if (!Object.keys(er).length) m.mutate();
  };
  return (
    <Modal open onClose={onClose} title={asset ? `Edit ${asset.tag}` : "Add asset"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>{asset ? "Save changes" : "Add asset"}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Asset tag" required error={errors.tag}><Input value={v.tag} onChange={(e) => set("tag", e.target.value)} placeholder="NX-AST-200" /></Field>
        <Field label="Type" required error={errors.type}><Input value={v.type} onChange={(e) => set("type", e.target.value)} list="asset-types" /></Field>
        <datalist id="asset-types">{["Laptop", "Monitor", "Mobile", "Keyboard", "Mouse", "Headset", "Docking station"].map((t) => <option key={t} value={t} />)}</datalist>
        <div className="sm:col-span-2"><Field label="Name / model" required error={errors.name}><Input value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="MacBook Pro 14" /></Field></div>
        <Field label="Serial number" error={errors.serial}><Input value={v.serial} onChange={(e) => set("serial", e.target.value)} /></Field>
        <Field label="Status" error={errors.status} hint={asset?.holder ? "Return the asset before changing status." : "Use Assign to give it to someone."}>
          <Select value={v.status} onChange={(e) => set("status", e.target.value)} disabled={!!asset?.holder}>{STATUSES.filter((s) => asset?.holder || s !== "ASSIGNED").map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select>
        </Field>
        <Field label="Purchased on" required error={errors.purchasedOn}><Input type="date" value={v.purchasedOn} onChange={(e) => set("purchasedOn", e.target.value)} /></Field>
        <Field label="Warranty ends" required error={errors.warrantyEnds}><Input type="date" value={v.warrantyEnds} onChange={(e) => set("warrantyEnds", e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function AssetDrawer({ asset, people, onClose, onEdit }: { asset: AssetRow; people: Person[]; onClose: () => void; onEdit: () => void }) {
  const qc = useQueryClient();
  const hist = useQuery({ queryKey: [LIST, "history", asset.id], queryFn: () => api.get<History>(`${LIST}/${asset.id}`) });
  const [who, setWho] = React.useState("");
  const [confirmDel, setConfirmDel] = React.useState(false);
  const done = (msg: string) => { toast.success(msg); qc.invalidateQueries({ queryKey: [LIST] }); qc.invalidateQueries({ queryKey: ["/api/admin/it/asset-requests"] }); onClose(); };
  const assign = useMutation({ mutationFn: () => api.post(`${LIST}/${asset.id}/assign`, { userId: who }), onSuccess: () => done("Asset assigned"), onError: (e) => toast.error(errMsg(e)) });
  const ret = useMutation({ mutationFn: (status: string) => api.post(`${LIST}/${asset.id}/return`, { status }), onSuccess: () => done("Return recorded"), onError: (e) => toast.error(errMsg(e)) });
  const del = useMutation({ mutationFn: () => api.del(`${LIST}/${asset.id}`), onSuccess: () => done("Asset deleted"), onError: (e) => { toast.error(errMsg(e)); setConfirmDel(false); } });
  const expired = new Date(asset.warrantyEnds) < new Date();
  return (
    <Drawer open onClose={onClose} title={asset.tag}>
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-semibold">{asset.name}</h3>
          <div className="mt-2 flex flex-wrap gap-2"><Badge tone={tone(asset.status)}>{label(asset.status)}</Badge><Badge>{asset.type}</Badge>{asset.returnPending && <Badge tone="amber">Return requested</Badge>}</div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-xs text-muted">Serial</dt><dd>{asset.serial || "–"}</dd></div>
            <div><dt className="text-xs text-muted">Held by</dt><dd>{asset.holder?.name ?? "In IT inventory"}</dd></div>
            <div><dt className="text-xs text-muted">Purchased</dt><dd>{fmtDate(asset.purchasedOn)}</dd></div>
            <div><dt className="text-xs text-muted">Warranty</dt><dd className={expired ? "text-bad" : ""}>{expired ? "Expired " : "Until "}{fmtDate(asset.warrantyEnds)}</dd></div>
          </dl>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={onEdit}><Pencil className="h-4 w-4" aria-hidden />Edit</Button>
          {asset.holder && <><Button variant="secondary" size="sm" loading={ret.isPending} onClick={() => ret.mutate("IN_STOCK")}><Undo2 className="h-4 w-4" aria-hidden />Check in to stock</Button><Button variant="secondary" size="sm" onClick={() => ret.mutate("REPAIR")}>Check in for repair</Button></>}
          {asset.status !== "ASSIGNED" && <Button variant="danger" size="sm" onClick={() => setConfirmDel(true)}><Trash2 className="h-4 w-4" aria-hidden />Delete</Button>}
        </div>
        {asset.status === "IN_STOCK" && (
          <div className="rounded-xl border border-line bg-surface2/50 p-4">
            <Field label="Assign to employee"><Select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose an employee</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <Button className="mt-3" size="sm" disabled={!who} loading={assign.isPending} onClick={() => assign.mutate()}><UserPlus className="h-4 w-4" aria-hidden />Assign</Button>
          </div>
        )}
        <section>
          <h4 className="mb-3 text-sm font-semibold">Assignment history</h4>
          {hist.isLoading && <Skeleton className="h-16" />}
          {hist.isError && <p className="text-sm text-bad">{errMsg(hist.error)}</p>}
          {hist.data && hist.data.history.length === 0 && <p className="text-sm text-muted">Never assigned.</p>}
          <ul className="space-y-2">
            {hist.data?.history.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm">
                <div><p className="font-medium">{h.user}</p><p className="text-xs text-muted">{fmtDate(h.assignedOn)} to {h.returnedOn ? fmtDate(h.returnedOn) : "present"}</p></div>
                {h.status === "PENDING" ? <Badge tone="amber">{h.requested ? "Requested" : "Return pending"}</Badge> : h.status === "REJECTED" ? <Badge tone="red">Declined</Badge> : <Badge tone={h.returnedOn ? "gray" : "green"}>{h.returnedOn ? "Returned" : "Current"}</Badge>}
              </li>
            ))}
          </ul>
        </section>
      </div>
      <Confirm open={confirmDel} onClose={() => setConfirmDel(false)} busy={del.isPending} danger onConfirm={() => del.mutate()} title="Delete asset" text={`Delete ${asset.tag} and its history? This cannot be undone.`} />
    </Drawer>
  );
}

function Requests() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["/api/admin/it/asset-requests"], queryFn: () => api.get<{ items: Pending[] }>("/api/admin/it/asset-requests").then((r) => r.items) });
  const decide = useMutation({
    mutationFn: (a: { id: string; approve: boolean }) => api.post(`/api/admin/it/asset-requests/${a.id}`, { approve: a.approve }),
    onSuccess: (_r, a) => { toast.success(a.approve ? "Approved" : "Declined"); qc.invalidateQueries({ queryKey: ["/api/admin/it/asset-requests"] }); qc.invalidateQueries({ queryKey: [LIST] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (q.isLoading) return <Skeleton className="h-24 rounded-2xl" />;
  if (q.isError) return <Card className="p-5 text-sm text-bad">{errMsg(q.error)} <button className="underline" onClick={() => q.refetch()}>Retry</button></Card>;
  if (!q.data?.length) return null;
  return (
    <Card>
      <CardHeader title="Requests awaiting review" subtitle="New asset requests with a reserved device, and return requests" />
      <ul className="divide-y divide-line p-2">
        {q.data.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
            <div className="text-sm"><p className="font-medium">{r.user.name} <span className="font-normal text-muted">{r.kind === "REQUEST" ? "requests" : "wants to return"}</span> {r.asset.name}</p><p className="font-mono text-xs text-muted">{r.asset.tag} · {fmtDate(r.requestedOn)}</p></div>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, approve: false })}><X className="h-4 w-4" aria-hidden />Decline</Button>
              <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, approve: true })}><Check className="h-4 w-4" aria-hidden />{r.kind === "REQUEST" ? "Approve & assign" : "Confirm return"}</Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function AdminAssets() {
  const q = useQuery({ queryKey: [LIST], queryFn: () => api.get<{ items: AssetRow[]; people: Person[] }>(LIST) });
  const [sel, setSel] = React.useState<AssetRow | null>(null);
  const [form, setForm] = React.useState<{ asset: AssetRow | null } | null>(null);
  const types = [...new Set((q.data?.items ?? []).map((a) => a.type))].sort();
  const cols: Column<AssetRow>[] = [
    { key: "tag", header: "Tag", sortValue: (r) => r.tag, cell: (r) => <span className="font-mono text-xs font-medium text-brand">{r.tag}</span> },
    { key: "name", header: "Asset", sortValue: (r) => r.name, cell: (r) => <div><p className="font-medium text-ink">{r.name}</p><p className="text-xs text-muted">{r.type}{r.serial && ` · ${r.serial}`}</p></div>, csv: (r) => r.name },
    { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <div className="flex flex-wrap gap-1"><Badge tone={tone(r.status)}>{label(r.status)}</Badge>{r.returnPending && <Badge tone="amber">Return pending</Badge>}</div>, csv: (r) => r.status },
    { key: "holder", header: "Assigned to", sortValue: (r) => r.holder?.name ?? "", hideOnMobile: true, cell: (r) => r.holder?.name ?? <span className="text-muted">In stock</span>, csv: (r) => r.holder?.name ?? "" },
    { key: "warrantyEnds", header: "Warranty", sortValue: (r) => new Date(r.warrantyEnds), hideOnMobile: true, cell: (r) => <span className={new Date(r.warrantyEnds) < new Date() ? "text-bad" : ""}>{fmtDate(r.warrantyEnds)}</span>, csv: (r) => fmtDate(r.warrantyEnds) },
  ];
  return (
    <div className="space-y-5">
      <Requests />
      <DataTable
        rows={q.data?.items} columns={cols} loading={q.isLoading} error={q.isError ? errMsg(q.error) : null} onRetry={() => q.refetch()}
        searchText={(r) => `${r.tag} ${r.name} ${r.type} ${r.serial} ${r.holder?.name ?? ""}`}
        filters={[
          { label: "Status", options: STATUSES.map((s) => ({ value: s, label: label(s) })), test: (r, v) => r.status === v },
          { label: "Type", options: types.map((t) => ({ value: t, label: t })), test: (r, v) => r.type === v },
          { label: "Warranty", options: [{ value: "expired", label: "Expired" }, { value: "soon", label: "Ends in 60 days" }], test: (r, v) => { const w = new Date(r.warrantyEnds).getTime(), n = Date.now(); return v === "expired" ? w < n : w >= n && w < n + 60 * 864e5; } },
        ]}
        toolbar={<Button size="sm" onClick={() => setForm({ asset: null })}><Plus className="h-4 w-4" aria-hidden />Add asset</Button>}
        onRowClick={setSel} exportName="asset-inventory" pageSize={10}
        empty={{ title: "No assets yet", text: "Add your first asset to start tracking inventory.", action: <Button onClick={() => setForm({ asset: null })}>Add asset</Button> }}
      />
      {sel && !form && <AssetDrawer asset={sel} people={q.data?.people ?? []} onClose={() => setSel(null)} onEdit={() => setForm({ asset: sel })} />}
      {form && <AssetForm asset={form.asset} onClose={() => { setForm(null); setSel(null); }} />}
    </div>
  );
}
