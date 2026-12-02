"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, Pencil, Plus, ThumbsUp, Trash2 } from "lucide-react";
import { Badge, Button, Confirm, Field, Input, Modal, Select, Skeleton, Textarea, label } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api, ApiError } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { errMsg } from "@/features/hr-requests/work-item";
import { IT_CATEGORIES, type KbItem } from "./shared";

const LIST = "/api/admin/it/kb";

function ArticleForm({ id, onClose }: { id: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const existing = useQuery({ queryKey: [LIST, id], enabled: !!id, queryFn: () => api.get<{ item: { title: string; category: string; body: string } }>(`${LIST}/${id}`).then((r) => r.item) });
  const [v, setV] = React.useState({ title: "", category: "OTHER", body: "" });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  React.useEffect(() => { if (existing.data) setV({ title: existing.data.title, category: existing.data.category, body: existing.data.body }); }, [existing.data]);
  const set = (k: string, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };
  const m = useMutation({
    mutationFn: () => (id ? api.patch(`${LIST}/${id}`, v) : api.post(LIST, v)),
    onSuccess: () => { toast.success(id ? "Article updated" : "Article published"); qc.invalidateQueries({ queryKey: [LIST] }); qc.invalidateQueries({ queryKey: ["/api/it/kb"] }); onClose(); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errMsg(e)); },
  });
  const submit = () => {
    const er: Record<string, string> = {};
    if (v.title.trim().length < 5) er.title = "Title must be at least 5 characters.";
    if (v.body.trim().length < 20) er.body = "Write at least 20 characters of content.";
    setErrors(er);
    if (!Object.keys(er).length) m.mutate();
  };
  return (
    <Modal open onClose={onClose} wide title={id ? "Edit article" : "New article"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} disabled={!!id && !existing.data} onClick={submit}>{id ? "Save changes" : "Publish"}</Button></>}>
      {id && existing.isLoading ? <div className="space-y-3"><Skeleton className="h-10" /><Skeleton className="h-40" /></div> : (
        <div className="space-y-4">
          <Field label="Title" required error={errors.title}><Input value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={160} /></Field>
          <Field label="Category" required error={errors.category}><Select value={v.category} onChange={(e) => set("category", e.target.value)}>{IT_CATEGORIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}</Select></Field>
          <Field label="Content" required error={errors.body} hint="Write step-by-step instructions. A new line starts a new paragraph."><Textarea rows={10} value={v.body} onChange={(e) => set("body", e.target.value)} /></Field>
        </div>
      )}
    </Modal>
  );
}

export function AdminKb() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [LIST], queryFn: () => api.get<{ items: KbItem[] }>(LIST).then((r) => r.items) });
  const [edit, setEdit] = React.useState<string | null | "new">(null);
  const [del, setDel] = React.useState<KbItem | null>(null);
  const rm = useMutation({
    mutationFn: (id: string) => api.del(`${LIST}/${id}`),
    onSuccess: () => { toast.success("Article deleted"); qc.invalidateQueries({ queryKey: [LIST] }); qc.invalidateQueries({ queryKey: ["/api/it/kb"] }); setDel(null); },
    onError: (e) => { toast.error(errMsg(e)); setDel(null); },
  });
  const cols: Column<KbItem>[] = [
    { key: "title", header: "Article", sortValue: (r) => r.title, cell: (r) => <div className="min-w-[220px]"><p className="font-medium text-ink">{r.title}</p><p className="line-clamp-1 text-xs text-muted">{r.snippet}</p></div>, csv: (r) => r.title },
    { key: "category", header: "Category", sortValue: (r) => r.category, cell: (r) => <Badge tone="brand">{label(r.category)}</Badge>, csv: (r) => r.category },
    { key: "views", header: "Views", sortValue: (r) => r.views, hideOnMobile: true, cell: (r) => <span className="flex items-center gap-1"><Eye className="h-3.5 w-3.5 text-muted" aria-hidden />{r.views}</span> },
    { key: "helpful", header: "Helpful", sortValue: (r) => r.helpful, hideOnMobile: true, cell: (r) => <span className="flex items-center gap-1"><ThumbsUp className="h-3.5 w-3.5 text-muted" aria-hidden />{r.helpful}</span> },
    { key: "updatedAt", header: "Updated", sortValue: (r) => new Date(r.updatedAt), hideOnMobile: true, cell: (r) => fmtDate(r.updatedAt), csv: (r) => fmtDate(r.updatedAt) },
    { key: "actions", header: "", className: "w-24 text-right", cell: (r) => (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <Button variant="ghost" size="icon" aria-label={`Edit ${r.title}`} onClick={() => setEdit(r.id)}><Pencil className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" aria-label={`Delete ${r.title}`} onClick={() => setDel(r)}><Trash2 className="h-4 w-4 text-bad" /></Button>
      </div>
    ) },
  ];
  return (
    <>
      <DataTable
        rows={q.data} columns={cols} loading={q.isLoading} error={q.isError ? errMsg(q.error) : null} onRetry={() => q.refetch()}
        searchText={(r) => `${r.title} ${r.snippet}`}
        filters={[{ label: "Category", options: IT_CATEGORIES.map((c) => ({ value: c, label: label(c) })), test: (r, v) => r.category === v }]}
        toolbar={<Button size="sm" onClick={() => setEdit("new")}><Plus className="h-4 w-4" aria-hidden />New article</Button>}
        onRowClick={(r) => setEdit(r.id)} exportName="knowledge-base"
        empty={{ title: "No articles yet", text: "Publish self-service guides to deflect common tickets.", action: <Button onClick={() => setEdit("new")}>New article</Button> }}
      />
      {edit && <ArticleForm key={edit} id={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
      <Confirm open={!!del} danger busy={rm.isPending} onClose={() => setDel(null)} onConfirm={() => del && rm.mutate(del.id)} title="Delete article" text={del ? `Delete "${del.title}"? Employees will no longer be able to find it.` : ""} />
    </>
  );
}
