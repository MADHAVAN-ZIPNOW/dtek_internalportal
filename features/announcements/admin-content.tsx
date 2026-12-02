"use client";
import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Paperclip, Pencil, Pin, Plus, Sparkles, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/client";
import { fmtDate, fmtDateTime } from "@/lib/utils";
import { Badge, Button, Card, Confirm, Field, Input, Modal, PageHeader, Tabs, Textarea } from "@/components/ui";
import { DataTable } from "@/components/data-table";
import { DocumentFormModal } from "@/features/documents/document-admin";
import { FileUpload } from "@/features/documents/file-upload";
import { RolePicker } from "@/features/documents/role-picker";
import type { DocCategory, DocDetail, DocItem } from "@/features/documents/types";
import type { Announcement } from "./announcements";
import type { EventItem } from "./events";

type Meta = { departments: { id: string; name: string }[]; categories: DocCategory[] };
type Tab = "announcements" | "documents" | "events";
const toLocal = (d?: string | Date | null) => { if (!d) return ""; const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const fromLocal = (s: string) => (s ? new Date(s).toISOString() : undefined);

export function ContentAdmin() {
  const [tab, setTab] = React.useState<Tab>("announcements");
  const meta = useQuery({ queryKey: ["admin-meta"], queryFn: () => api.get<Meta>("/api/admin/content/meta") });
  return (
    <>
      <PageHeader title="Content management" subtitle="Publish announcements, policies and company events." />
      <div className="space-y-5">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "announcements", label: "Announcements" }, { id: "documents", label: "Policies & documents" }, { id: "events", label: "Events" }]} />
        {tab === "announcements" && <AnnouncementsAdmin meta={meta.data} />}
        {tab === "documents" && <DocumentsAdmin meta={meta.data} />}
        {tab === "events" && <EventsAdmin />}
      </div>
    </>
  );
}

/* ---------------- Announcements ---------------- */
type AdminAnn = Announcement & { audience: string[]; departmentIds: string[] };
const annState = (a: Announcement) => { const n = Date.now(); return new Date(a.publishAt).getTime() > n ? "Scheduled" : a.expiresAt && new Date(a.expiresAt).getTime() <= n ? "Expired" : "Live"; };

function AnnouncementsAdmin({ meta }: { meta?: Meta }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-ann"], queryFn: () => api.get<{ items: AdminAnn[] }>("/api/admin/content/announcements") });
  const [edit, setEdit] = React.useState<AdminAnn | "new" | null>(null);
  const [del, setDel] = React.useState<AdminAnn | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-ann"] }); qc.invalidateQueries({ queryKey: ["announcements"] }); };
  const patch = useMutation({ mutationFn: (v: { id: string; data: Record<string, unknown> }) => api.patch(`/api/admin/content/announcements/${v.id}`, v.data), onSuccess: () => { toast.success("Updated"); refresh(); }, onError: (e) => toast.error(e.message) });
  const rm = useMutation({ mutationFn: (id: string) => api.del(`/api/admin/content/announcements/${id}`), onSuccess: () => { toast.success("Announcement deleted"); setDel(null); refresh(); }, onError: (e) => toast.error(e.message) });
  return (
    <>
      <DataTable rows={q.data?.items} loading={q.isLoading} error={q.error ? (q.error as Error).message : null} onRetry={() => q.refetch()} exportName="announcements" searchText={(r) => `${r.title} ${r.author}`}
        filters={[{ label: "Status", options: ["Live", "Scheduled", "Expired"].map((s) => ({ value: s, label: s })), test: (r, v) => annState(r) === v }]}
        toolbar={<Button size="sm" onClick={() => setEdit("new")}><Plus className="h-4 w-4" />New announcement</Button>}
        empty={{ title: "No announcements", text: "Write the first one.", action: <Button onClick={() => setEdit("new")}><Plus className="h-4 w-4" />New announcement</Button> }}
        columns={[
          { key: "title", header: "Title", sortValue: (r) => r.title, cell: (r) => <div className="min-w-0"><p className="font-medium text-ink">{r.title}</p><p className="text-xs text-muted">{r.audience.length ? r.audience.join(", ").toLowerCase().replace(/_/g, " ") : "Everyone"}{r.departmentIds.length ? ` · ${r.departmentIds.length} dept` : ""}</p></div> },
          { key: "status", header: "Status", csv: (r) => annState(r), sortValue: (r) => annState(r), cell: (r) => { const s = annState(r); return <Badge tone={s === "Live" ? "green" : s === "Scheduled" ? "blue" : "gray"}>{s}</Badge>; } },
          { key: "publishAt", header: "Publish", hideOnMobile: true, sortValue: (r) => r.publishAt, cell: (r) => fmtDate(r.publishAt), csv: (r) => fmtDate(r.publishAt) },
          { key: "expiresAt", header: "Expires", hideOnMobile: true, cell: (r) => (r.expiresAt ? fmtDate(r.expiresAt) : "Never"), csv: (r) => (r.expiresAt ? fmtDate(r.expiresAt) : "") },
          { key: "flags", header: "Pin / feature", csv: (r) => `${r.pinned ? "pinned " : ""}${r.featured ? "featured" : ""}`.trim(), cell: (r) => (
            <span className="inline-flex gap-1">
              <Button variant={r.pinned ? "soft" : "ghost"} size="icon" aria-pressed={r.pinned} aria-label={r.pinned ? `Unpin ${r.title}` : `Pin ${r.title}`} onClick={() => patch.mutate({ id: r.id, data: { pinned: !r.pinned } })}><Pin className="h-4 w-4" /></Button>
              <Button variant={r.featured ? "soft" : "ghost"} size="icon" aria-pressed={r.featured} aria-label={r.featured ? `Unfeature ${r.title}` : `Feature ${r.title}`} onClick={() => patch.mutate({ id: r.id, data: { featured: !r.featured } })}><Sparkles className="h-4 w-4" /></Button>
            </span>) },
          { key: "a", header: "", className: "text-right", cell: (r) => <span className="inline-flex gap-1"><Button variant="ghost" size="icon" aria-label={`Edit ${r.title}`} onClick={() => setEdit(r)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" aria-label={`Delete ${r.title}`} onClick={() => setDel(r)}><Trash2 className="h-4 w-4" /></Button></span> },
        ]} />
      <AnnouncementForm open={!!edit} item={edit === "new" ? null : edit} meta={meta} onClose={() => setEdit(null)} onSaved={refresh} />
      <Confirm open={!!del} danger busy={rm.isPending} onClose={() => setDel(null)} title="Delete announcement" text={`Delete “${del?.title}” permanently? Employees will no longer see it.`} onConfirm={() => del && rm.mutate(del.id)} />
    </>
  );
}

function AnnouncementForm({ open, item, meta, onClose, onSaved }: { open: boolean; item: AdminAnn | null; meta?: Meta; onClose: () => void; onSaved: () => void }) {
  const blank = { title: "", body: "", imageUrl: "", pinned: false, featured: false, audience: [] as string[], departmentIds: [] as string[], publishAt: "", expiresAt: "", attachments: [] as { name: string; url: string }[] };
  const [f, setF] = React.useState(blank);
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    if (!open) return;
    setErrs({});
    setF(item ? { title: item.title, body: item.body, imageUrl: item.imageUrl, pinned: item.pinned, featured: item.featured, audience: item.audience, departmentIds: item.departmentIds, publishAt: toLocal(item.publishAt), expiresAt: toLocal(item.expiresAt), attachments: item.attachments } : { ...blank, publishAt: toLocal(new Date()) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item]);
  const save = useMutation({
    mutationFn: () => {
      const data = { title: f.title, body: f.body, imageUrl: f.imageUrl, pinned: f.pinned, featured: f.featured, audience: f.audience, departmentIds: f.departmentIds, attachments: f.attachments, publishAt: fromLocal(f.publishAt), expiresAt: f.expiresAt ? fromLocal(f.expiresAt) : null };
      return item ? api.patch(`/api/admin/content/announcements/${item.id}`, data) : api.post("/api/admin/content/announcements", data);
    },
    onSuccess: () => { toast.success(item ? "Announcement updated" : "Announcement published"); onSaved(); onClose(); },
    onError: (e) => { if (e instanceof ApiError) { setErrs(e.fields ?? {}); toast.error(e.message); } },
  });
  const up = <K extends keyof typeof blank>(k: K, v: (typeof blank)[K]) => setF((p) => ({ ...p, [k]: v }));
  const toggleDept = (id: string) => up("departmentIds", f.departmentIds.includes(id) ? f.departmentIds.filter((x) => x !== id) : [...f.departmentIds, id]);
  return (
    <Modal open={open} onClose={onClose} wide title={item ? "Edit announcement" : "New announcement"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>{item ? "Save changes" : "Publish"}</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Title" required error={errs.title}><Input value={f.title} onChange={(e) => up("title", e.target.value)} maxLength={160} /></Field>
        <Field label="Message" required error={errs.body} hint="Supports # headings, - bullets, 1. lists and **bold**."><Textarea className="min-h-[140px]" value={f.body} onChange={(e) => up("body", e.target.value)} /></Field>
        <Field label="Image URL" error={errs.imageUrl} hint="Paste a link or upload below."><Input value={f.imageUrl} onChange={(e) => up("imageUrl", e.target.value)} placeholder="https://…" /></Field>
        <FileUpload label="Upload image" accept="image/*" value={null} onChange={(u) => u && up("imageUrl", u.url)} />
        {f.imageUrl && <img src={f.imageUrl} alt="Preview" className="max-h-40 rounded-xl object-cover" />}
        <div className="space-y-2">
          <p className="text-sm font-medium text-ink">Attachments</p>
          {f.attachments.map((a) => <span key={a.url} className="mr-2 inline-flex items-center gap-1 rounded-full bg-surface2 px-2.5 py-1 text-xs"><Paperclip className="h-3 w-3" />{a.name}<button type="button" aria-label={`Remove ${a.name}`} onClick={() => up("attachments", f.attachments.filter((x) => x.url !== a.url))}><X className="h-3.5 w-3.5" /></button></span>)}
          <FileUpload label="Add attachment" value={null} onChange={(u) => u && up("attachments", [...f.attachments, { name: u.name, url: u.url }].slice(0, 8))} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Publish at" error={errs.publishAt}><Input type="datetime-local" value={f.publishAt} onChange={(e) => up("publishAt", e.target.value)} /></Field>
          <Field label="Expires at" error={errs.expiresAt} hint="Leave empty to keep it up."><Input type="datetime-local" value={f.expiresAt} onChange={(e) => up("expiresAt", e.target.value)} /></Field>
        </div>
        <RolePicker value={f.audience} onChange={(v) => up("audience", v)} legend="Audience (roles)" />
        <fieldset className="space-y-1.5"><legend className="text-sm font-medium text-ink">Departments</legend>
          <div className="flex flex-wrap gap-2">{meta?.departments.map((d) => <label key={d.id} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${f.departmentIds.includes(d.id) ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:bg-surface2"}`}><input type="checkbox" className="sr-only" checked={f.departmentIds.includes(d.id)} onChange={() => toggleDept(d.id)} />{d.name}</label>)}</div>
          <p className="text-xs text-muted">{f.departmentIds.length ? "Only these departments will see it." : "No department selected: all departments."}</p></fieldset>
        <div className="flex flex-wrap gap-5 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.pinned} onChange={(e) => up("pinned", e.target.checked)} />Pin to top</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.featured} onChange={(e) => up("featured", e.target.checked)} />Feature on dashboard</label>
        </div>
      </form>
    </Modal>
  );
}

/* ---------------- Documents ---------------- */
function DocumentsAdmin({ meta }: { meta?: Meta }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-docs"], queryFn: () => api.get<{ items: DocItem[]; total: number }>("/api/documents?size=50") });
  const [edit, setEdit] = React.useState<DocDetail | "new" | null>(null);
  const [del, setDel] = React.useState<DocItem | null>(null);
  const [loadingId, setLoadingId] = React.useState("");
  const rm = useMutation({ mutationFn: (id: string) => api.del(`/api/documents/${id}`), onSuccess: () => { toast.success("Document deleted"); setDel(null); qc.invalidateQueries({ queryKey: ["admin-docs"] }); qc.invalidateQueries({ queryKey: ["docs"] }); qc.invalidateQueries({ queryKey: ["docs-pending"] }); }, onError: (e) => toast.error(e.message) });
  async function openEdit(d: DocItem) {
    setLoadingId(d.id);
    try { setEdit(await api.get<DocDetail>(`/api/documents/${d.id}`)); } catch (e) { toast.error((e as Error).message); } finally { setLoadingId(""); }
  }
  return (
    <>
      <DataTable rows={q.data?.items} loading={q.isLoading} error={q.error ? (q.error as Error).message : null} onRetry={() => q.refetch()} exportName="documents" searchText={(r) => `${r.title} ${r.tags.join(" ")}`}
        filters={[{ label: "Category", options: (meta?.categories ?? []).map((c) => ({ value: c.id, label: c.name })), test: (r, v) => r.category.id === v }, { label: "Type", options: [{ value: "m", label: "Mandatory" }, { value: "o", label: "Optional" }], test: (r, v) => r.mandatory === (v === "m") }]}
        toolbar={<Button size="sm" onClick={() => setEdit("new")}><Plus className="h-4 w-4" />New document</Button>}
        empty={{ title: "No documents", action: <Button onClick={() => setEdit("new")}><Plus className="h-4 w-4" />New document</Button> }}
        columns={[
          { key: "title", header: "Document", sortValue: (r) => r.title, cell: (r) => <div><p className="font-medium text-ink">{r.title}</p><p className="text-xs text-muted">{r.category.name} · v{r.version}</p></div>, csv: (r) => r.title },
          { key: "audience", header: "Visible to", hideOnMobile: true, cell: (r) => (r.audience.length ? r.audience.join(", ").toLowerCase().replace(/_/g, " ") : "Everyone"), csv: (r) => r.audience.join(" ") || "ALL" },
          { key: "mandatory", header: "Policy", sortValue: (r) => (r.mandatory ? 1 : 0), cell: (r) => (r.mandatory ? <Badge tone="amber">Mandatory</Badge> : <Badge>Optional</Badge>), csv: (r) => (r.mandatory ? "Mandatory" : "Optional") },
          { key: "updatedAt", header: "Updated", hideOnMobile: true, sortValue: (r) => r.updatedAt, cell: (r) => fmtDate(r.updatedAt), csv: (r) => fmtDate(r.updatedAt) },
          { key: "a", header: "", className: "text-right", cell: (r) => (
            <span className="inline-flex gap-1">
              <Link href={`/documents/${r.id}`} aria-label={`Open ${r.title}`}><Button variant="ghost" size="icon"><Eye className="h-4 w-4" /></Button></Link>
              <Button variant="ghost" size="icon" aria-label={`Edit ${r.title}`} loading={loadingId === r.id} onClick={() => openEdit(r)}>{loadingId === r.id ? null : <Pencil className="h-4 w-4" />}</Button>
              <Button variant="ghost" size="icon" aria-label={`Delete ${r.title}`} onClick={() => setDel(r)}><Trash2 className="h-4 w-4" /></Button>
            </span>) },
        ]} />
      <p className="text-xs text-muted">To publish a new version or see who has acknowledged a policy, open the document.</p>
      <DocumentFormModal open={!!edit} onClose={() => setEdit(null)} categories={meta?.categories ?? []} doc={edit === "new" ? null : edit} onSaved={() => qc.invalidateQueries({ queryKey: ["admin-docs"] })} />
      <Confirm open={!!del} danger busy={rm.isPending} onClose={() => setDel(null)} title="Delete document" text={`Delete “${del?.title}” with all its versions and acknowledgements? This cannot be undone.`} onConfirm={() => del && rm.mutate(del.id)} />
    </>
  );
}

/* ---------------- Events ---------------- */
function EventsAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-events"], queryFn: () => api.get<{ items: EventItem[] }>("/api/admin/content/events") });
  const [edit, setEdit] = React.useState<EventItem | "new" | null>(null);
  const [del, setDel] = React.useState<EventItem | null>(null);
  const [att, setAtt] = React.useState<EventItem | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-events"] }); qc.invalidateQueries({ queryKey: ["events-month"] }); qc.invalidateQueries({ queryKey: ["events-upcoming"] }); };
  const rm = useMutation({ mutationFn: (id: string) => api.del(`/api/admin/content/events/${id}`), onSuccess: () => { toast.success("Event deleted"); setDel(null); refresh(); }, onError: (e) => toast.error(e.message) });
  return (
    <>
      <DataTable rows={q.data?.items} loading={q.isLoading} error={q.error ? (q.error as Error).message : null} onRetry={() => q.refetch()} exportName="events" searchText={(r) => `${r.title} ${r.location}`}
        filters={[{ label: "Type", options: [{ value: "o", label: "Optional" }, { value: "m", label: "Mandatory" }], test: (r, v) => r.optional === (v === "o") }]}
        toolbar={<Button size="sm" onClick={() => setEdit("new")}><Plus className="h-4 w-4" />New event</Button>}
        empty={{ title: "No events", action: <Button onClick={() => setEdit("new")}><Plus className="h-4 w-4" />New event</Button> }}
        columns={[
          { key: "title", header: "Event", sortValue: (r) => r.title, cell: (r) => <div><p className="font-medium text-ink">{r.title}</p><p className="text-xs text-muted">{r.location || "No location"}</p></div>, csv: (r) => r.title },
          { key: "createdBy", header: "Created by", sortValue: (r) => r.createdBy ?? "", cell: (r) => r.createdBy ?? <span className="text-muted">Unknown</span>, csv: (r) => r.createdBy ?? "", hideOnMobile: true },
          { key: "startsAt", header: "Starts", sortValue: (r) => r.startsAt, cell: (r) => fmtDateTime(r.startsAt), csv: (r) => fmtDateTime(r.startsAt) },
          { key: "optional", header: "Type", hideOnMobile: true, cell: (r) => (r.optional ? <Badge tone="brand">Optional</Badge> : <Badge tone="amber">Mandatory</Badge>), csv: (r) => (r.optional ? "Optional" : "Mandatory") },
          { key: "registrations", header: "Registered", sortValue: (r) => r.registrations, cell: (r) => (r.optional ? `${r.registrations}${r.capacity ? ` / ${r.capacity}` : ""}` : "-"), csv: (r) => r.registrations },
          { key: "a", header: "", className: "text-right", cell: (r) => (
            <span className="inline-flex gap-1">
              {r.optional && <Button variant="ghost" size="icon" aria-label={`Attendees of ${r.title}`} onClick={() => setAtt(r)}><Users className="h-4 w-4" /></Button>}
              <Button variant="ghost" size="icon" aria-label={`Edit ${r.title}`} onClick={() => setEdit(r)}><Pencil className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" aria-label={`Delete ${r.title}`} onClick={() => setDel(r)}><Trash2 className="h-4 w-4" /></Button>
            </span>) },
        ]} />
      <EventForm open={!!edit} item={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={refresh} />
      <Attendees ev={att} onClose={() => setAtt(null)} />
      <Confirm open={!!del} danger busy={rm.isPending} onClose={() => setDel(null)} title="Delete event" text={`Delete “${del?.title}” and its ${del?.registrations ?? 0} registrations?`} onConfirm={() => del && rm.mutate(del.id)} />
    </>
  );
}

function EventForm({ open, item, onClose, onSaved }: { open: boolean; item: EventItem | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = React.useState({ title: "", description: "", startsAt: "", endsAt: "", location: "", optional: true, capacity: "0" });
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    if (!open) return;
    setErrs({});
    setF(item ? { title: item.title, description: item.description, startsAt: toLocal(item.startsAt), endsAt: toLocal(item.endsAt), location: item.location, optional: item.optional, capacity: String(item.capacity) } : { title: "", description: "", startsAt: "", endsAt: "", location: "", optional: true, capacity: "0" });
  }, [open, item]);
  const save = useMutation({
    mutationFn: () => {
      const data = { ...f, startsAt: fromLocal(f.startsAt), endsAt: fromLocal(f.endsAt), capacity: Number(f.capacity || 0) };
      return item ? api.put(`/api/admin/content/events/${item.id}`, data) : api.post("/api/admin/content/events", data);
    },
    onSuccess: () => { toast.success(item ? "Event updated" : "Event created"); onSaved(); onClose(); },
    onError: (e) => { if (e instanceof ApiError) { setErrs(e.fields ?? {}); toast.error(e.message); } },
  });
  return (
    <Modal open={open} onClose={onClose} title={item ? "Edit event" : "New event"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>{item ? "Save changes" : "Create event"}</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Title" required error={errs.title}><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={160} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Starts" required error={errs.startsAt}><Input type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
          <Field label="Ends" required error={errs.endsAt}><Input type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        </div>
        <Field label="Location" error={errs.location}><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Chennai HQ, Atrium" /></Field>
        <Field label="Description" error={errs.description}><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5" checked={f.optional} onChange={(e) => setF({ ...f, optional: e.target.checked })} /><span><span className="font-medium text-ink">Optional (employees can register)</span><br /><span className="text-muted">Untick for mandatory events with no RSVP.</span></span></label>
        {f.optional && <Field label="Capacity" error={errs.capacity} hint="0 means unlimited."><Input type="number" min="0" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} /></Field>}
      </form>
    </Modal>
  );
}

type Att = { id: string; name: string; email: string; code: string; department: string; registeredAt: string };
function Attendees({ ev, onClose }: { ev: EventItem | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ["attendees", ev?.id], queryFn: () => api.get<{ items: Att[] }>(`/api/admin/content/events/${ev!.id}/attendees`), enabled: !!ev });
  return (
    <Modal open={!!ev} onClose={onClose} wide title={ev ? `Attendees: ${ev.title}` : "Attendees"}>
      <Card className="border-0 shadow-none">
        <DataTable rows={q.data?.items} loading={q.isLoading} error={q.error ? (q.error as Error).message : null} onRetry={() => q.refetch()} pageSize={8} exportName={`attendees-${ev?.title.toLowerCase().replace(/\W+/g, "-") ?? "event"}`} searchText={(r) => `${r.name} ${r.email} ${r.department}`}
          empty={{ title: "No registrations yet" }}
          columns={[
            { key: "name", header: "Name", sortValue: (r) => r.name, cell: (r) => <div><p className="font-medium text-ink">{r.name}</p><p className="text-xs text-muted">{r.email}</p></div>, csv: (r) => r.name },
            { key: "department", header: "Department", hideOnMobile: true },
            { key: "registeredAt", header: "Registered", sortValue: (r) => r.registeredAt, cell: (r) => fmtDateTime(r.registeredAt), csv: (r) => fmtDateTime(r.registeredAt) },
          ]} />
      </Card>
    </Modal>
  );
}
