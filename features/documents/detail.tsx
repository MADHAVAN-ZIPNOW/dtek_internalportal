"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileDown, History, Pencil, ShieldAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import { useUser } from "@/components/providers";
import { can } from "@/lib/rbac";
import { api } from "@/lib/client";
import { fmtDate, fmtDateTime } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, ErrorState, PageHeader, Skeleton, Tabs } from "@/components/ui";
import { AckTracking, DocumentFormModal, PublishVersionModal } from "./document-admin";
import { SafeText } from "./safe-text";
import { fileSize, type DocCategory, type DocDetail } from "./types";

export function DocumentDetail({ id }: { id: string }) {
  const user = useUser();
  const admin = can(user.roles, "content.manage");
  const qc = useQueryClient();
  const [tab, setTab] = React.useState<"preview" | "versions" | "tracking">("preview");
  const [editing, setEditing] = React.useState(false);
  const [publishing, setPublishing] = React.useState(false);
  const q = useQuery({ queryKey: ["doc", id], queryFn: () => api.get<DocDetail>(`/api/documents/${id}`), retry: false });
  const cats = useQuery({ queryKey: ["admin-meta"], queryFn: () => api.get<{ categories: DocCategory[] }>("/api/admin/content/meta"), enabled: admin });
  const ack = useMutation({
    mutationFn: () => api.post(`/api/documents/${id}/acknowledge`),
    onSuccess: () => { toast.success("Thank you, your acknowledgement is recorded"); qc.invalidateQueries({ queryKey: ["doc", id] }); qc.invalidateQueries({ queryKey: ["docs"] }); qc.invalidateQueries({ queryKey: ["docs-pending"] }); },
    onError: (e) => toast.error(e.message),
  });

  if (q.isLoading) return <div className="space-y-4"><Skeleton className="h-8 w-1/3" /><Card className="space-y-3 p-6"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-4" /><Skeleton className="h-4 w-5/6" /><Skeleton className="h-40" /></Card></div>;
  if (q.error || !q.data) {
    const gone = (q.error as { status?: number } | null)?.status === 404;
    return <Card><ErrorState message={gone ? "This document does not exist or is not available to your role." : (q.error as Error)?.message ?? "Could not load the document."} onRetry={gone ? undefined : () => q.refetch()} /></Card>;
  }
  const d = q.data;
  return (
    <>
      <PageHeader crumbs={[{ label: "Documents & policies", href: "/documents" }, { label: d.category.name }, { label: d.title }]} title={d.title} subtitle={d.description || undefined}
        actions={<>
          <a href={`/api/documents/${id}/download`}><Button variant="secondary"><Download className="h-4 w-4" />Download .md</Button></a>
          {d.fileUrl && <a href={`/api/documents/${id}/download?kind=file`}><Button variant="secondary"><FileDown className="h-4 w-4" />Original file{d.fileSize ? ` (${fileSize(d.fileSize)})` : ""}</Button></a>}
          {admin && <><Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" />Edit</Button><Button onClick={() => setPublishing(true)}><Upload className="h-4 w-4" />New version</Button></>}
        </>} />

      {d.needsAck && (
        <Card className="mb-5 flex flex-wrap items-center gap-4 border-amber-500/40 bg-amber-500/5 p-5" role="alert">
          <ShieldAlert className="h-6 w-6 shrink-0 text-warn" aria-hidden />
          <div className="min-w-0 flex-1"><p className="font-semibold text-ink">You must acknowledge this policy</p><p className="text-sm text-muted">Please read version {d.version} below, then confirm that you have read and understood it.</p></div>
          <Button loading={ack.isPending} onClick={() => ack.mutate()}><CheckCircle2 className="h-4 w-4" />I acknowledge</Button>
        </Card>
      )}
      {d.mandatory && !d.needsAck && d.acknowledgedAt && (
        <Card className="mb-5 flex items-center gap-3 border-emerald-500/30 bg-emerald-500/5 p-4"><CheckCircle2 className="h-5 w-5 text-ok" aria-hidden /><p className="text-sm text-ink">You acknowledged version {d.version} on {fmtDateTime(d.acknowledgedAt)}.</p></Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0 space-y-4">
          <Tabs value={tab} onChange={setTab} tabs={[{ id: "preview", label: "Preview" }, { id: "versions", label: "Version history", count: d.versions.length }, ...(admin && d.mandatory ? [{ id: "tracking" as const, label: "Acknowledgements" }] : [])]} />
          {tab === "preview" && (
            <Card className="p-6 sm:p-8">
              {d.content.trim() ? <SafeText text={d.content} /> : <p className="text-sm text-muted">{d.fileUrl ? "This document is provided as a file. Use the “Original file” button to open it." : "This document has no text content yet."}</p>}
            </Card>
          )}
          {tab === "versions" && (
            <Card>
              <CardHeader title={<span className="inline-flex items-center gap-2"><History className="h-4 w-4" />Version history</span>} />
              <ol className="space-y-0 p-5">
                {d.versions.map((v, i) => (
                  <li key={v.id} className="relative flex gap-3 pb-5 last:pb-0">
                    <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${i === 0 ? "bg-brand" : "bg-line"}`} aria-hidden />
                    <div><p className="text-sm font-medium text-ink">Version {v.version} {i === 0 && <Badge tone="brand" className="ml-1">Current</Badge>}</p><p className="text-sm text-muted">{v.note || "No notes"}</p><p className="text-xs text-muted">{fmtDateTime(v.createdAt)}</p></div>
                  </li>
                ))}
              </ol>
            </Card>
          )}
          {tab === "tracking" && admin && <AckTracking id={id} />}
        </div>
        <aside>
          <Card className="space-y-3 p-5 text-sm">
            <Row k="Category" v={d.category.name} /><Row k="Version" v={`v${d.version}`} /><Row k="Last updated" v={fmtDate(d.updatedAt)} /><Row k="Published by" v={d.uploadedBy.name} />
            <Row k="Visible to" v={d.audience.length ? d.audience.map((a) => a.replace("_", " ").toLowerCase()).join(", ") : "Everyone"} />
            {d.mandatory && <Row k="Acknowledgement" v="Mandatory" />}
            {d.tags.length > 0 && <div className="flex flex-wrap gap-1.5 pt-1">{d.tags.map((t) => <Badge key={t}>#{t}</Badge>)}</div>}
          </Card>
        </aside>
      </div>
      {admin && <>
        <DocumentFormModal open={editing} onClose={() => setEditing(false)} categories={cats.data?.categories ?? [d.category]} doc={d} />
        <PublishVersionModal open={publishing} onClose={() => setPublishing(false)} doc={d} />
      </>}
    </>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><span className="text-muted">{k}</span><span className="text-right font-medium capitalize text-ink">{v}</span></div>;
