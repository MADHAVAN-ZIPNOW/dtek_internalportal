"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Cpu, KeyRound, Plus, Radio, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/client";
import { Badge, Button, Card, CardHeader, Confirm, EmptyState, ErrorState, Field, Input, Modal, Skeleton } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { fmtDateTime, timeAgo } from "@/lib/utils";

type Device = { id: string; name: string; vendor: string; serial: string; location: string; active: boolean; lastSeenAt: string | null; punches24h: number };
type Punch = { id: string; employeeCode: string; name: string; at: string; direction: string; known: boolean };

function Copyable({ text }: { text: string }) {
  const [ok, setOk] = React.useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-surface2 px-3 py-2 font-mono text-xs">
      <span className="min-w-0 flex-1 break-all">{text}</span>
      <button onClick={() => { void navigator.clipboard?.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }} aria-label="Copy" className="rounded p-1 hover:bg-line">{ok ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}</button>
    </div>
  );
}

export function DevicesAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["devices"], queryFn: () => api.get<{ devices: Device[]; unknownCodes: string[] }>("/api/admin/devices"), refetchInterval: 15_000 });
  const [adding, setAdding] = React.useState(false);
  const [f, setF] = React.useState({ name: "", vendor: "ZKTeco / eSSL", serial: "", location: "" });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [key, setKey] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState<Device | null>(null);
  const [del, setDel] = React.useState<Device | null>(null);
  const [testCode, setTestCode] = React.useState("");
  const [origin, setOrigin] = React.useState("");
  React.useEffect(() => setOrigin(window.location.origin), []);

  const punches = useQuery({ queryKey: ["device-punches", open?.id], enabled: !!open, queryFn: () => api.get<{ items: Punch[] }>(`/api/admin/devices/${open!.id}/punches`), refetchInterval: 8000 });
  const add = useMutation({
    mutationFn: () => api.post<{ id: string; key: string }>("/api/admin/devices", f),
    onSuccess: (r) => { setAdding(false); setKey(r.key); setF({ name: "", vendor: "ZKTeco / eSSL", serial: "", location: "" }); qc.invalidateQueries({ queryKey: ["devices"] }); },
    onError: (e) => { if (e instanceof ApiError) setErrors(e.fields ?? { _: e.message }); },
  });
  const rotate = useMutation({ mutationFn: (id: string) => api.patch<{ key: string }>(`/api/admin/devices/${id}`, { rotateKey: true }), onSuccess: (r) => setKey(r.key), onError: (e) => toast.error(e.message) });
  const toggle = useMutation({ mutationFn: (d: Device) => api.patch(`/api/admin/devices/${d.id}`, { active: !d.active }), onSuccess: () => qc.invalidateQueries({ queryKey: ["devices"] }) });
  const remove = useMutation({ mutationFn: (d: Device) => api.del(`/api/admin/devices/${d.id}`), onSuccess: () => { setDel(null); setOpen(null); toast.success("Machine removed."); qc.invalidateQueries({ queryKey: ["devices"] }); } });
  const test = useMutation({
    mutationFn: () => api.post<{ accepted: number; duplicates: number; unknownCodes: string[] }>(`/api/admin/devices/${open!.id}/test`, { employeeCode: testCode }),
    onSuccess: (r) => { r.unknownCodes.length ? toast.warning(`No employee has the code ${r.unknownCodes[0]}.`) : toast.success("Test punch recorded. Check the employee's Attendance."); qc.invalidateQueries({ queryKey: ["device-punches"] }); qc.invalidateQueries({ queryKey: ["devices"] }); },
    onError: (e) => toast.error(e.message),
  });

  const cols: Column<Device>[] = [
    { key: "name", header: "Machine", sortValue: (d) => d.name, cell: (d) => <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand"><Cpu className="h-4 w-4" /></span><div><p className="font-medium">{d.name}</p><p className="text-xs text-muted">{d.vendor || "Device"} · {d.location || "No location"}</p></div></div>, csv: (d) => d.name },
    { key: "serial", header: "Serial", cell: (d) => <code className="text-xs">{d.serial}</code>, csv: (d) => d.serial, hideOnMobile: true },
    { key: "seen", header: "Last seen", sortValue: (d) => d.lastSeenAt ?? "", cell: (d) => d.lastSeenAt ? <span className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${Date.now() - new Date(d.lastSeenAt).getTime() < 10 * 60_000 ? "bg-ok" : "bg-warn"}`} />{timeAgo(d.lastSeenAt)}</span> : <span className="text-muted">Never connected</span>, csv: (d) => d.lastSeenAt ?? "" },
    { key: "p", header: "Punches (24h)", sortValue: (d) => d.punches24h, cell: (d) => d.punches24h, csv: (d) => d.punches24h },
    { key: "s", header: "Status", cell: (d) => <Badge tone={d.active ? "green" : "gray"}>{d.active ? "Active" : "Disabled"}</Badge>, csv: (d) => (d.active ? "Active" : "Disabled") },
  ];

  return (
    <div className="space-y-6">
      {q.data?.unknownCodes.length ? (
        <div role="alert" className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-3 text-sm text-warn">
          <b>Some punches could not be matched to an employee.</b> The machine uses codes that no employee has: {q.data.unknownCodes.join(", ")}. Make the machine&apos;s user ID equal the employee code (for example NX1001).
        </div>
      ) : null}
      {q.error ? <ErrorState message={q.error.message} onRetry={() => q.refetch()} /> : (
        <DataTable rows={q.data?.devices} columns={cols} loading={q.isLoading} onRowClick={setOpen} searchText={(d) => `${d.name} ${d.serial} ${d.location}`} exportName="attendance-devices"
          empty={{ title: "No machines connected yet", text: "Register your punch machine to bring its in and out times into Attendance automatically.", action: <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Register a machine</Button> }}
          toolbar={<Button size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Register a machine</Button>} />
      )}

      <Card>
        <CardHeader title="How a machine connects" subtitle="Pick the way your machine supports" />
        <div className="grid gap-4 p-5 text-sm md:grid-cols-3">
          <div className="space-y-2"><p className="font-semibold">1. Machine pushes (ZKTeco, eSSL, Biomax)</p><p className="text-muted">On the machine: Menu, Comm., Cloud Server Setting (ADMS). Server address = this site, port 443 or 80. Then register its serial number here.</p><Copyable text={origin.replace(/^https?:\/\//, "")} /></div>
          <div className="space-y-2"><p className="font-semibold">2. Send punches yourself (any system)</p><p className="text-muted">POST JSON with the machine&apos;s key in the <code>X-Device-Key</code> header.</p><Copyable text={`${origin}/api/devices/punches`} /></div>
          <div className="space-y-2"><p className="font-semibold">3. Bridge program (machine only on your office network)</p><p className="text-muted">Run <code>scripts/device-bridge</code> on any office PC. It reads the machine over the network and sends the punches here. See its README.</p></div>
        </div>
      </Card>

      <Modal open={adding} onClose={() => setAdding(false)} title="Register a machine" footer={<><Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button><Button loading={add.isPending} onClick={() => { setErrors({}); add.mutate(); }}>Register</Button></>}>
        <div className="space-y-4">
          <Field label="Name" error={errors.name} required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Chennai HQ, main gate" /></Field>
          <Field label="Serial number" error={errors.serial} hint="Printed on the machine, or in Menu → System Info." required><Input value={f.serial} onChange={(e) => setF({ ...f, serial: e.target.value })} /></Field>
          <Field label="Brand / model" error={errors.vendor}><Input value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} /></Field>
          <Field label="Location" error={errors.location}><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>
          {errors._ && <p role="alert" className="text-sm text-bad">{errors._}</p>}
        </div>
      </Modal>

      <Modal open={!!key} onClose={() => setKey(null)} title="Machine key (shown once)" footer={<Button onClick={() => setKey(null)}>I have saved it</Button>}>
        <p className="mb-3 text-sm text-muted">Use this key in the <code>X-Device-Key</code> header or in the bridge program. It cannot be shown again; rotate it if you lose it.</p>
        {key && <Copyable text={key} />}
      </Modal>

      <Modal open={!!open} onClose={() => setOpen(null)} wide title={open?.name ?? ""} footer={open && <>
        <Button variant="secondary" onClick={() => toggle.mutate(open, { onSuccess: () => setOpen({ ...open, active: !open.active }) })}>{open.active ? "Disable" : "Enable"}</Button>
        <Button variant="secondary" loading={rotate.isPending} onClick={() => rotate.mutate(open.id)}><KeyRound className="h-4 w-4" />Rotate key</Button>
        <Button variant="danger" onClick={() => setDel(open)}><Trash2 className="h-4 w-4" />Remove</Button></>}>
        {open && (
          <div className="space-y-5">
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <div><p className="text-xs text-muted">Serial</p><p className="font-mono">{open.serial}</p></div>
              <div><p className="text-xs text-muted">Last seen</p><p>{open.lastSeenAt ? fmtDateTime(open.lastSeenAt) : "Never"}</p></div>
              <div><p className="text-xs text-muted">Punches in 24 hours</p><p>{open.punches24h}</p></div>
            </div>
            <div className="rounded-xl border border-dashed border-line p-3">
              <p className="mb-2 text-sm font-medium">Send a test punch</p>
              <div className="flex gap-2"><Input value={testCode} onChange={(e) => setTestCode(e.target.value)} placeholder="Employee code, e.g. NX1006" aria-label="Employee code" /><Button loading={test.isPending} disabled={!testCode} onClick={() => test.mutate()}><Radio className="h-4 w-4" />Test</Button></div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">Recent punches</p>
              {punches.isLoading ? <Skeleton className="h-20" /> : !punches.data?.items.length ? <EmptyState title="No punches yet" text="They appear here as soon as the machine reports." /> : (
                <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                  {punches.data.items.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2"><span><b>{p.employeeCode}</b> {p.name ? `· ${p.name}` : <Badge tone="amber">No employee</Badge>}</span><span className="text-muted">{fmtDateTime(p.at)}</span></li>)}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>
      <Confirm open={!!del} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del)} busy={remove.isPending} danger title="Remove this machine?" text="Its punch history is deleted. Attendance already recorded for employees stays." />
    </div>
  );
}
