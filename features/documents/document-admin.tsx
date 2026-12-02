"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/client";
import { Badge, Button, Card, Field, Input, Modal, Select, Textarea, Skeleton, ErrorState } from "@/components/ui";
import { DataTable } from "@/components/data-table";
import { fmtDateTime } from "@/lib/utils";
import { FileUpload, type Uploaded } from "./file-upload";
import { RolePicker } from "./role-picker";
import type { AckTrack, DocCategory, DocDetail, DocItem } from "./types";

type Existing = Pick<DocItem, "id" | "title" | "description" | "tags" | "mandatory" | "audience" | "fileUrl" | "fileName" | "fileSize"> & { category: { id: string }; content?: string };

export function DocumentFormModal({ open, onClose, categories, doc, onSaved }: { open: boolean; onClose: () => void; categories: DocCategory[]; doc?: Existing | null; onSaved?: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = React.useState({ title: "", description: "", categoryId: "", tags: "", mandatory: false, audience: [] as string[], content: "" });
  const [file, setFile] = React.useState<Uploaded | null>(null);
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    if (!open) return;
    setErrs({});
    if (doc) {
      setF({ title: doc.title, description: doc.description, categoryId: doc.category.id, tags: doc.tags.join(", "), mandatory: doc.mandatory, audience: doc.audience, content: doc.content ?? "" });
      setFile(doc.fileUrl ? { url: doc.fileUrl, name: doc.fileName, size: doc.fileSize } : null);
    } else { setF({ title: "", description: "", categoryId: categories[0]?.id ?? "", tags: "", mandatory: false, audience: [], content: "" }); setFile(null); }
  }, [open, doc, categories]);

  const save = useMutation({
    mutationFn: () => {
      const body = { title: f.title, description: f.description, categoryId: f.categoryId, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean), mandatory: f.mandatory, audience: f.audience, content: f.content, fileUrl: file?.url ?? "", fileName: file?.name ?? "", fileSize: file?.size ?? 0 };
      return doc ? api.patch(`/api/documents/${doc.id}`, body) : api.post("/api/documents", body);
    },
    onSuccess: () => { toast.success(doc ? "Document updated" : "Document created"); qc.invalidateQueries({ queryKey: ["docs"] }); qc.invalidateQueries({ queryKey: ["admin-docs"] }); qc.invalidateQueries({ queryKey: ["doc"] }); onSaved?.(); onClose(); },
    onError: (e) => { if (e instanceof ApiError) { setErrs(e.fields ?? {}); toast.error(e.message); } },
  });
  const up = (k: string, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  return (
    <Modal open={open} onClose={onClose} wide title={doc ? "Edit document" : "New document"}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>{doc ? "Save changes" : "Create document"}</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Title" required error={errs.title}><Input value={f.title} onChange={(e) => up("title", e.target.value)} maxLength={160} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" required error={errs.categoryId}>
            <Select value={f.categoryId} onChange={(e) => up("categoryId", e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </Field>
          <Field label="Tags" hint="Comma separated" error={errs.tags}><Input value={f.tags} onChange={(e) => up("tags", e.target.value)} placeholder="policy, leave" /></Field>
        </div>
        <Field label="Short description" error={errs.description}><Textarea className="min-h-[64px]" value={f.description} onChange={(e) => up("description", e.target.value)} maxLength={600} /></Field>
        <Field label="Content" hint="Supports # headings, - bullets, 1. lists and **bold**." error={errs.content}><Textarea className="min-h-[160px] font-mono text-[13px]" value={f.content} onChange={(e) => up("content", e.target.value)} /></Field>
        <div className="space-y-1.5"><p className="text-sm font-medium text-ink">Attached file <span className="font-normal text-muted">(optional)</span></p><FileUpload value={file} onChange={setFile} /></div>
        <RolePicker value={f.audience} onChange={(v) => up("audience", v)} />
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5" checked={f.mandatory} onChange={(e) => up("mandatory", e.target.checked)} /><span><span className="font-medium text-ink">Mandatory policy</span><br /><span className="text-muted">Everyone who can see it must acknowledge the current version.</span></span></label>
      </form>
    </Modal>
  );
}

export function PublishVersionModal({ open, onClose, doc }: { open: boolean; onClose: () => void; doc: DocDetail | null }) {
  const qc = useQueryClient();
  const [note, setNote] = React.useState("");
  const [content, setContent] = React.useState("");
  const [file, setFile] = React.useState<Uploaded | null>(null);
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  React.useEffect(() => { if (open && doc) { setNote(""); setContent(doc.content); setFile(null); setErrs({}); } }, [open, doc]);
  const publish = useMutation({
    mutationFn: () => api.post(`/api/documents/${doc!.id}/versions`, { note, content, ...(file ? { fileUrl: file.url, fileName: file.name, fileSize: file.size } : {}) }),
    onSuccess: () => { toast.success(`Version ${doc!.version + 1} published`); qc.invalidateQueries({ queryKey: ["doc"] }); qc.invalidateQueries({ queryKey: ["docs"] }); qc.invalidateQueries({ queryKey: ["doc-acks"] }); onClose(); },
    onError: (e) => { if (e instanceof ApiError) { setErrs(e.fields ?? {}); toast.error(e.message); } },
  });
  if (!doc) return null;
  return (
    <Modal open={open} onClose={onClose} wide title={`Publish version ${doc.version + 1}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={publish.isPending} onClick={() => publish.mutate()}>Publish version</Button></>}>
      <div className="space-y-4">
        {doc.mandatory && <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-warn">This is a mandatory policy: everyone will need to acknowledge the new version again.</p>}
        <Field label="What changed?" required error={errs.note}><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Updated notice period clause" /></Field>
        <Field label="Content"><Textarea className="min-h-[200px] font-mono text-[13px]" value={content} onChange={(e) => setContent(e.target.value)} /></Field>
        <div className="space-y-1.5"><p className="text-sm font-medium text-ink">Replace attached file <span className="font-normal text-muted">(optional)</span></p><FileUpload value={file} onChange={setFile} /></div>
      </div>
    </Modal>
  );
}

export function AckTracking({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["doc-acks", id], queryFn: () => api.get<AckTrack>(`/api/documents/${id}/acknowledgements`) });
  if (q.isLoading) return <Card className="space-y-3 p-5"><Skeleton className="h-5 w-48" /><Skeleton className="h-24" /></Card>;
  if (q.error || !q.data) return <Card><ErrorState message={(q.error as Error)?.message ?? "Could not load acknowledgements."} onRetry={() => q.refetch()} /></Card>;
  const t = q.data;
  return (
    <div className="space-y-3">
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="text-[15px] font-semibold">Acknowledgement tracking</h3><p className="text-xs text-muted">Version {t.document.version}: {t.done} of {t.total} people have acknowledged.</p></div>
          <div className="flex items-center gap-3">
            <span className="text-2xl font-semibold">{t.percent}%</span>
            <a href={`/api/documents/${id}/acknowledgements?format=csv`}><Button variant="secondary" size="sm" type="button"><Download className="h-4 w-4" />Export CSV</Button></a>
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={t.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Acknowledgement completion"><div className="h-full rounded-full bg-brand" style={{ width: `${t.percent}%` }} /></div>
      </Card>
      <DataTable rows={t.rows} pageSize={8} exportName={`acknowledgements-v${t.document.version}`} searchText={(r) => `${r.name} ${r.email} ${r.department}`}
        filters={[{ label: "Status", options: [{ value: "done", label: "Acknowledged" }, { value: "pending", label: "Pending" }], test: (r, v) => (v === "done") === !!r.acknowledgedAt }]}
        columns={[
          { key: "name", header: "Name", sortValue: (r) => r.name, cell: (r) => <div><p className="font-medium text-ink">{r.name}</p><p className="text-xs text-muted">{r.email}</p></div>, csv: (r) => r.name },
          { key: "department", header: "Department", hideOnMobile: true, sortValue: (r) => r.department },
          { key: "status", header: "Status", csv: (r) => (r.acknowledgedAt ? "Acknowledged" : "Pending"), sortValue: (r) => (r.acknowledgedAt ? 1 : 0), cell: (r) => <Badge tone={r.acknowledgedAt ? "green" : "amber"}>{r.acknowledgedAt ? "Acknowledged" : "Pending"}</Badge> },
          { key: "at", header: "Acknowledged on", hideOnMobile: true, csv: (r) => (r.acknowledgedAt ? fmtDateTime(r.acknowledgedAt) : ""), cell: (r) => (r.acknowledgedAt ? fmtDateTime(r.acknowledgedAt) : <span className="text-muted">-</span>) },
        ]} />
    </div>
  );
}
