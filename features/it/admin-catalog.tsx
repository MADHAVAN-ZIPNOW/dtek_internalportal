"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card, Confirm, EmptyState, ErrorState, Field, Input, Modal, Select, Skeleton, Textarea, label } from "@/components/ui";
import { api, ApiError } from "@/lib/client";
import { errMsg, PRIORITIES } from "@/features/hr-requests/work-item";
import { CATALOG_ICONS, CatalogIcon, IT_CATEGORIES, type CatalogItem } from "./shared";

const LIST = "/api/admin/it/catalog";
const blank = (): CatalogItem => ({ id: `svc-${Date.now().toString(36)}`, name: "", description: "", icon: "Laptop", category: "OTHER", priority: "MEDIUM", assetType: "", template: "", enabled: true });

export function AdminCatalog() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [LIST], queryFn: () => api.get<{ items: CatalogItem[] }>(LIST).then((r) => r.items) });
  const [edit, setEdit] = React.useState<{ item: CatalogItem; isNew: boolean } | null>(null);
  const [del, setDel] = React.useState<CatalogItem | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (items: CatalogItem[]) => api.put(LIST, { items: items.map((i) => ({ ...i, assetType: i.assetType || undefined })) }),
    onSuccess: () => { toast.success("Catalog saved"); qc.invalidateQueries({ queryKey: [LIST] }); qc.invalidateQueries({ queryKey: ["/api/it/catalog"] }); setEdit(null); setDel(null); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k.split(".").pop()!, v]))); toast.error(errMsg(e)); setDel(null); },
  });
  const items = q.data ?? [];
  const commit = () => {
    if (!edit) return;
    if (edit.item.name.trim().length < 2) { setErrors({ name: "Name is required" }); return; }
    save.mutate(edit.isNew ? [...items, edit.item] : items.map((i) => (i.id === edit.item.id ? edit.item : i)));
  };
  const set = (k: keyof CatalogItem, v: string | boolean) => { if (edit) { setEdit({ ...edit, item: { ...edit.item, [k]: v } }); setErrors((e) => ({ ...e, [k]: "" })); } };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Services employees can request from the helpdesk. Each opens a pre-filled ticket, or an asset request when an asset type is set.</p>
        <Button onClick={() => { setErrors({}); setEdit({ item: blank(), isNew: true }); }}><Plus className="h-4 w-4" aria-hidden />Add service</Button>
      </div>
      {q.isLoading && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div>}
      {q.isError && <Card><ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /></Card>}
      {q.data && !items.length && <Card><EmptyState title="No services" text="Add a service to build your catalog." action={<Button onClick={() => setEdit({ item: blank(), isNew: true })}>Add service</Button>} /></Card>}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((i) => (
          <li key={i.id}>
            <Card className={`flex h-full flex-col p-5 ${i.enabled ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><CatalogIcon name={i.icon} className="h-5 w-5" /></span>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" aria-label={`Edit ${i.name}`} onClick={() => { setErrors({}); setEdit({ item: i, isNew: false }); }}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${i.name}`} onClick={() => setDel(i)}><Trash2 className="h-4 w-4 text-bad" /></Button>
                </div>
              </div>
              <h3 className="mt-3 font-semibold">{i.name}</h3>
              <p className="mt-1 flex-1 text-sm text-muted">{i.description}</p>
              <div className="mt-3 flex flex-wrap gap-1.5"><Badge>{label(i.category)}</Badge><Badge tone="blue">{label(i.priority)}</Badge>{i.assetType && <Badge tone="brand">Asset: {i.assetType}</Badge>}{!i.enabled && <Badge tone="amber">Hidden</Badge>}</div>
            </Card>
          </li>
        ))}
      </ul>
      {edit && (
        <Modal open onClose={() => setEdit(null)} wide title={edit.isNew ? "Add service" : "Edit service"} footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} onClick={commit}>Save</Button></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="Name" required error={errors.name}><Input value={edit.item.name} onChange={(e) => set("name", e.target.value)} maxLength={80} /></Field></div>
            <div className="sm:col-span-2"><Field label="Description" error={errors.description}><Input value={edit.item.description} onChange={(e) => set("description", e.target.value)} maxLength={240} /></Field></div>
            <Field label="Icon"><Select value={edit.item.icon} onChange={(e) => set("icon", e.target.value)}>{Object.keys(CATALOG_ICONS).map((k) => <option key={k}>{k}</option>)}</Select></Field>
            <Field label="Ticket category"><Select value={edit.item.category} onChange={(e) => set("category", e.target.value)}>{IT_CATEGORIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}</Select></Field>
            <Field label="Default priority"><Select value={edit.item.priority} onChange={(e) => set("priority", e.target.value)}>{PRIORITIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}</Select></Field>
            <Field label="Asset type" hint="Set for hardware: opens an asset request instead of a ticket."><Input value={edit.item.assetType ?? ""} onChange={(e) => set("assetType", e.target.value)} placeholder="e.g. Laptop" maxLength={40} /></Field>
            <div className="sm:col-span-2"><Field label="Ticket template" hint="Pre-fills the description for the requester."><Textarea rows={4} value={edit.item.template} onChange={(e) => set("template", e.target.value)} maxLength={1000} /></Field></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.item.enabled} onChange={(e) => set("enabled", e.target.checked)} />Visible to employees</label>
          </div>
        </Modal>
      )}
      <Confirm open={!!del} danger busy={save.isPending} onClose={() => setDel(null)} onConfirm={() => del && save.mutate(items.filter((i) => i.id !== del.id))} title="Remove service" text={del ? `Remove "${del.name}" from the catalog?` : ""} />
    </div>
  );
}
