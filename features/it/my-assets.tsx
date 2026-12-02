"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Laptop, Monitor, PackagePlus, Smartphone, Keyboard, Box, Undo2 } from "lucide-react";
import { Badge, Button, Card, Confirm, EmptyState, ErrorState, Field, Modal, Select, Skeleton, Textarea, type Tone } from "@/components/ui";
import { api, ApiError } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { errMsg, PRIORITIES } from "@/features/hr-requests/work-item";

type MyAsset = { id: string; state: "IN_USE" | "REQUESTED" | "RETURN_PENDING" | "RETURNED" | "REJECTED"; assignedOn: string; returnedOn: string | null; asset: { id: string; tag: string; name: string; type: string; serial: string; warrantyEnds: string } };
const STATE: Record<MyAsset["state"], { text: string; tone: Tone }> = {
  IN_USE: { text: "In use", tone: "green" }, REQUESTED: { text: "Request pending", tone: "amber" }, RETURN_PENDING: { text: "Return pending", tone: "amber" }, RETURNED: { text: "Returned", tone: "gray" }, REJECTED: { text: "Request declined", tone: "red" },
};
const typeIcon = (t: string) => (/laptop/i.test(t) ? Laptop : /monitor/i.test(t) ? Monitor : /mobile|phone/i.test(t) ? Smartphone : /key/i.test(t) ? Keyboard : Box);
export const ASSET_TYPES = ["Laptop", "Monitor", "Mobile", "Keyboard", "Mouse", "Headset", "Docking station"];
const KEY = ["/api/it/assets"];

export function AssetRequestModal({ open, onClose, initialType, onDone }: { open: boolean; onClose: () => void; initialType?: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const [type, setType] = React.useState(initialType ?? "Laptop");
  const [reason, setReason] = React.useState("");
  const [priority, setPriority] = React.useState("MEDIUM");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  React.useEffect(() => { if (open) { setType(initialType ?? "Laptop"); setReason(""); setErrors({}); } }, [open, initialType]);
  const m = useMutation({
    mutationFn: () => api.post<{ ticket: { code: string }; reserved: boolean }>("/api/it/assets/request", { type, reason, priority }),
    onSuccess: (r) => { toast.success(`Request raised as ${r.ticket.code}`); qc.invalidateQueries({ queryKey: KEY }); qc.invalidateQueries({ queryKey: ["/api/it/tickets"] }); onClose(); onDone?.(); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errMsg(e)); },
  });
  return (
    <Modal open={open} onClose={onClose} title="Request an asset" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => (reason.trim().length < 10 ? setErrors({ reason: "Tell us why you need it (at least 10 characters)." }) : m.mutate())}>Submit request</Button></>}>
      <div className="space-y-4">
        <Field label="What do you need?" required error={errors.type}>
          <Select value={type} onChange={(e) => setType(e.target.value)}>{[...new Set([...ASSET_TYPES, ...(initialType ? [initialType] : [])])].map((t) => <option key={t}>{t}</option>)}</Select>
        </Field>
        <Field label="Priority"><Select value={priority} onChange={(e) => setPriority(e.target.value)}>{[...PRIORITIES].reverse().map((p) => <option key={p} value={p}>{p[0] + p.slice(1).toLowerCase()}</option>)}</Select></Field>
        <Field label="Reason" required error={errors.reason} hint="A ticket is raised for you and IT will reserve a device from stock when one is available."><Textarea rows={4} value={reason} onChange={(e) => { setReason(e.target.value); setErrors({}); }} /></Field>
      </div>
    </Modal>
  );
}

export function MyAssets() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => api.get<{ items: MyAsset[] }>("/api/it/assets").then((r) => r.items) });
  const [ret, setRet] = React.useState<MyAsset | null>(null);
  const [req, setReq] = React.useState(false);
  const doReturn = useMutation({
    mutationFn: (id: string) => api.post(`/api/it/assets/${id}/return`),
    onSuccess: () => { toast.success("Return requested. IT will confirm the hand-over."); qc.invalidateQueries({ queryKey: KEY }); setRet(null); },
    onError: (e) => { toast.error(errMsg(e)); setRet(null); },
  });
  const items = q.data ?? [];
  const current = items.filter((a) => a.state !== "RETURNED" && a.state !== "REJECTED");
  const history = items.filter((a) => a.state === "RETURNED" || a.state === "REJECTED");
  const card = (a: MyAsset) => {
    const I = typeIcon(a.asset.type);
    const s = STATE[a.state];
    const warrantyOver = new Date(a.asset.warrantyEnds) < new Date();
    return (
      <li key={a.id}>
        <Card className="flex h-full flex-col p-5">
          <div className="flex items-start justify-between gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand"><I className="h-5 w-5" aria-hidden /></span>
            <Badge tone={s.tone}>{s.text}</Badge>
          </div>
          <h3 className="mt-3 font-semibold text-ink">{a.asset.name}</h3>
          <p className="font-mono text-xs text-muted">{a.asset.tag}{a.asset.serial && ` · ${a.asset.serial}`}</p>
          <dl className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-muted">{a.state === "REQUESTED" ? "Requested" : "Assigned"}</dt><dd>{fmtDate(a.assignedOn)}</dd></div>
            {a.returnedOn ? <div className="flex justify-between"><dt className="text-muted">Returned</dt><dd>{fmtDate(a.returnedOn)}</dd></div> : <div className="flex justify-between"><dt className="text-muted">Warranty</dt><dd className={warrantyOver ? "text-bad" : ""}>{warrantyOver ? "Expired " : "Until "}{fmtDate(a.asset.warrantyEnds)}</dd></div>}
          </dl>
          {a.state === "IN_USE" && <Button className="mt-4" variant="secondary" size="sm" onClick={() => setRet(a)}><Undo2 className="h-4 w-4" aria-hidden />Request return</Button>}
        </Card>
      </li>
    );
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Devices and accessories assigned to you.</p>
        <Button onClick={() => setReq(true)}><PackagePlus className="h-4 w-4" aria-hidden />Request an asset</Button>
      </div>
      {q.isLoading && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}</div>}
      {q.isError && <Card><ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /></Card>}
      {q.data && current.length === 0 && <Card><EmptyState icon={<Laptop className="h-6 w-6" />} title="No assets assigned" text="Request a laptop, monitor or accessory and IT will take it from there." action={<Button onClick={() => setReq(true)}>Request an asset</Button>} /></Card>}
      {current.length > 0 && <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{current.map(card)}</ul>}
      {history.length > 0 && <section><h3 className="mb-3 text-sm font-semibold">History</h3><ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{history.map(card)}</ul></section>}
      <Confirm open={!!ret} onClose={() => setRet(null)} busy={doReturn.isPending} onConfirm={() => ret && doReturn.mutate(ret.id)} title="Request return" text={ret ? `Return ${ret.asset.name} (${ret.asset.tag})? IT will review the request and arrange the hand-over.` : ""} />
      <AssetRequestModal open={req} onClose={() => setReq(false)} />
    </div>
  );
}
