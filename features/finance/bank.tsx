"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link2, Link2Off, Plus, Upload, Wallet } from "lucide-react";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, Select, Skeleton, Stat, Tabs } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api, ApiError } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { MAX_CSV_BYTES } from "@/lib/finance/bank-csv";
import { FIN, money, TabEmpty, TabError, TabLoading, errText, today, useFinanceRights } from "./shared";
import { ReasonDialog } from "./bills";

type Account = { id: string; name: string; kind: string; accountNo: string; openingBalance: number; openingDate: string; active: boolean; balance: number; reconciledBalance: number; unreconciledTotal: number; unreconciledCount: number };
type Entry = { id: string; accountId: string; entryDate: string; description: string; reference: string; amount: number; source: string; reconciled: boolean; matchedType: string; voidedAt: string | null };
type Candidate = { type: "PAYMENT" | "EXPENSE" | "BILL"; id: string; date: string; amount: string; label: string };
type Recon = { account: Account; items: (Entry & { candidates: Candidate[] })[] };
type Preview = { rows: { line: number; date: string; description: string; reference: string; amount: string; error?: string; duplicate?: boolean }[]; truncated: boolean; summary: { total: number; valid: number; duplicates: number; errors: number } };

/* ------------------------------------------------------------------ forms */

function AccountForm({ account, onClose }: { account: Account | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = React.useState({ name: account?.name ?? "", kind: account?.kind ?? "BANK", accountNo: account?.accountNo ?? "", openingBalance: account ? String(account.openingBalance) : "0", openingDate: (account?.openingDate ?? today()).slice(0, 10) });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const set = (k: string, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };
  const m = useMutation({
    mutationFn: () => (account ? api.patch(`${FIN}/bank/accounts/${account.id}`, v) : api.post(`${FIN}/bank/accounts`, v)),
    onSuccess: () => { toast.success(account ? "Account updated" : "Account added"); qc.invalidateQueries({ queryKey: [FIN] }); onClose(); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errText(e)); },
  });
  return (
    <Modal open onClose={onClose} title={account ? `Edit ${account.name}` : "Add account"} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => (v.name.trim().length < 2 ? setErrors({ name: "Name is required" }) : m.mutate())}>{account ? "Save changes" : "Add account"}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" required error={errors.name}><Input value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="HDFC current account" autoFocus /></Field>
        <Field label="Type" error={errors.kind}><Select value={v.kind} onChange={(e) => set("kind", e.target.value)}><option value="BANK">Bank account</option><option value="CASH">Cash in hand</option></Select></Field>
        <Field label="Account number" error={errors.accountNo}><Input value={v.accountNo} onChange={(e) => set("accountNo", e.target.value)} /></Field>
        <Field label="Opening balance (₹)" error={errors.openingBalance} hint="Locked once the account has entries"><Input inputMode="decimal" value={v.openingBalance} onChange={(e) => set("openingBalance", e.target.value)} /></Field>
        {!account && <Field label="Opening date" error={errors.openingDate}><Input type="date" value={v.openingDate} onChange={(e) => set("openingDate", e.target.value)} /></Field>}
        {account && <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={account.active} readOnly disabled />Active (use Deactivate below to change)</label>}
      </div>
      {account && <Button className="mt-4" variant="secondary" size="sm" onClick={() => api.patch(`${FIN}/bank/accounts/${account.id}`, { active: !account.active }).then(() => { toast.success(account.active ? "Deactivated" : "Reactivated"); qc.invalidateQueries({ queryKey: [FIN] }); onClose(); }).catch((e) => toast.error(errText(e)))}>{account.active ? "Deactivate account" : "Reactivate account"}</Button>}
    </Modal>
  );
}

function EntryForm({ account, onClose }: { account: Account; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = React.useState({ entryDate: today(), description: "", reference: "", direction: "OUT", amount: "" });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const set = (k: string, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };
  const m = useMutation({
    mutationFn: () => api.post(`${FIN}/bank/entries`, { ...v, accountId: account.id }),
    onSuccess: () => { toast.success("Entry added"); qc.invalidateQueries({ queryKey: [FIN] }); onClose(); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errText(e)); },
  });
  const submit = () => {
    const er: Record<string, string> = {};
    if (v.description.trim().length < 2) er.description = "Describe the entry";
    if (!(Number(v.amount) > 0)) er.amount = "Enter an amount";
    setErrors(er);
    if (!Object.keys(er).length) m.mutate();
  };
  return (
    <Modal open onClose={onClose} title={`Add entry to ${account.name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>Add entry</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date" required error={errors.entryDate}><Input type="date" value={v.entryDate} onChange={(e) => set("entryDate", e.target.value)} /></Field>
        <Field label="Type" error={errors.direction}><Select value={v.direction} onChange={(e) => set("direction", e.target.value)}><option value="OUT">Money out</option><option value="IN">Money in</option></Select></Field>
        <div className="sm:col-span-2"><Field label="Description" required error={errors.description}><Input value={v.description} onChange={(e) => set("description", e.target.value)} maxLength={300} autoFocus /></Field></div>
        <Field label="Amount (₹)" required error={errors.amount}><Input inputMode="decimal" value={v.amount} onChange={(e) => set("amount", e.target.value)} /></Field>
        <Field label="Reference" error={errors.reference}><Input value={v.reference} onChange={(e) => set("reference", e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function ImportDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const qc = useQueryClient();
  const [csv, setCsv] = React.useState("");
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState("");
  const preview = useMutation({ mutationFn: (text: string) => api.post<Preview>(`${FIN}/bank/import`, { accountId: account.id, csv: text, commit: false }), onError: (e) => setError(errText(e)) });
  const commit = useMutation({
    mutationFn: () => api.post<{ imported: number; duplicates: number; errors: number; closedPeriod: number }>(`${FIN}/bank/import`, { accountId: account.id, csv, commit: true }),
    onSuccess: (r) => { toast.success(`${r.imported} line${r.imported === 1 ? "" : "s"} imported${r.duplicates ? `, ${r.duplicates} duplicate${r.duplicates === 1 ? "" : "s"} skipped` : ""}`); qc.invalidateQueries({ queryKey: [FIN] }); onClose(); },
    onError: (e) => toast.error(errText(e)),
  });
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setError(""); preview.reset();
    if (!/\.(csv|txt)$/i.test(f.name)) { setError("Choose a .csv file."); return; }
    if (f.size > MAX_CSV_BYTES) { setError("The file is larger than 2 MB."); return; }
    const text = await f.text();
    setCsv(text); setName(f.name);
    preview.mutate(text);
  };
  const p = preview.data;
  return (
    <Modal open wide onClose={onClose} title={`Import a statement into ${account.name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={commit.isPending} disabled={!p || p.summary.valid === 0} onClick={() => commit.mutate()}>Import {p ? p.summary.valid : 0} line{p?.summary.valid === 1 ? "" : "s"}</Button></>}>
      <div className="space-y-4">
        <Field label="Bank statement (CSV)" hint="Needs Date and Description columns, then Debit and Credit columns (or one Amount column). Dates as dd/mm/yyyy or yyyy-mm-dd. Up to 5,000 lines."><input type="file" accept=".csv,.txt,text/csv" aria-label="Choose a statement CSV file" onChange={(e) => pick(e.target.files?.[0])} className="text-sm" /></Field>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        {preview.isPending && <Skeleton className="h-24" />}
        {p && (
          <>
            <p className="text-sm"><span className="font-medium">{name}</span>: <span className="text-ok">{p.summary.valid} ready</span> · {p.summary.duplicates} already imported · <span className={p.summary.errors ? "text-bad" : ""}>{p.summary.errors} with problems</span>{p.truncated && " · only the first 5,000 lines are read"}</p>
            <div className="max-h-72 overflow-auto rounded-xl border border-line">
              <table className="w-full text-xs"><thead><tr className="bg-surface2/60 text-left text-muted"><th className="px-3 py-2">Line</th><th className="px-3 py-2">Date</th><th className="px-3 py-2">Description</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2">Result</th></tr></thead>
                <tbody>{p.rows.slice(0, 200).map((r) => (
                  <tr key={r.line} className="border-t border-line"><td className="px-3 py-1.5">{r.line}</td><td className="px-3 py-1.5">{r.date}</td><td className="px-3 py-1.5">{r.description}</td><td className="px-3 py-1.5 text-right">{money(Number(r.amount))}</td>
                    <td className="px-3 py-1.5">{r.error ? <span className="text-bad">{r.error}</span> : r.duplicate ? <span className="text-muted">Already imported</span> : <span className="text-ok">Ready</span>}</td></tr>
                ))}</tbody></table>
            </div>
            {p.rows.length > 200 && <p className="text-xs text-muted">Showing the first 200 of {p.rows.length} lines. All ready lines are imported.</p>}
          </>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ cash book */

function CashBook({ account }: { account: Account }) {
  const { manage } = useFinanceRights();
  const q = useQuery({ queryKey: [FIN, "bank", "entries", account.id], queryFn: () => api.get<{ items: Entry[] }>(`${FIN}/bank/entries?accountId=${account.id}`).then((r) => r.items) });
  const qc = useQueryClient();
  const [adding, setAdding] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [voiding, setVoiding] = React.useState<Entry | null>(null);
  const voidM = useMutation({
    mutationFn: (reason: string) => api.post(`${FIN}/bank/entries/${voiding!.id}/void`, { reason }),
    onSuccess: () => { toast.success("Entry voided"); setVoiding(null); qc.invalidateQueries({ queryKey: [FIN] }); }, onError: (e) => toast.error(errText(e)),
  });
  const state = (r: Entry) => (r.voidedAt ? "VOID" : r.reconciled ? "RECONCILED" : "OPEN");
  const cols: Column<Entry>[] = [
    { key: "date", header: "Date", sortValue: (r) => new Date(r.entryDate), cell: (r) => fmtDate(r.entryDate), csv: (r) => fmtDate(r.entryDate) },
    { key: "desc", header: "Description", sortValue: (r) => r.description, cell: (r) => <div className={r.voidedAt ? "line-through opacity-60" : ""}><p className="font-medium text-ink">{r.description}</p><p className="text-xs text-muted">{r.reference || "–"}{r.source !== "MANUAL" && ` · ${r.source.toLowerCase()}`}</p></div>, csv: (r) => r.description },
    { key: "in", header: "Money in", className: "text-right", sortValue: (r) => Math.max(0, r.amount), cell: (r) => (r.amount > 0 ? <span className="text-ok">{money(r.amount)}</span> : ""), csv: (r) => (r.amount > 0 ? r.amount : "") },
    { key: "out", header: "Money out", className: "text-right", sortValue: (r) => Math.max(0, -r.amount), cell: (r) => (r.amount < 0 ? <span>{money(-r.amount)}</span> : ""), csv: (r) => (r.amount < 0 ? -r.amount : "") },
    { key: "status", header: "Status", sortValue: (r) => state(r), cell: (r) => (r.voidedAt ? <Badge>Void</Badge> : r.reconciled ? <Badge tone="green">Matched</Badge> : <Badge tone="amber">Not matched</Badge>), csv: (r) => state(r) },
    ...(manage ? [{ key: "act", header: "", cell: (r: Entry) => (!r.voidedAt && r.source !== "PAYMENT" ? <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setVoiding(r); }}>Void</Button> : null) }] : []),
  ];
  if (q.isLoading) return <TabLoading cards={1} />;
  if (q.isError || !q.data) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  return (
    <>
      <DataTable
        rows={q.data} columns={cols} searchText={(r) => `${r.description} ${r.reference}`}
        filters={[{ label: "Status", options: [{ value: "OPEN", label: "Not matched" }, { value: "RECONCILED", label: "Matched" }, { value: "VOID", label: "Void" }], test: (r, v) => state(r) === v }]}
        toolbar={manage && account.active ? <><Button size="sm" variant="secondary" onClick={() => setImporting(true)}><Upload className="h-4 w-4" aria-hidden />Import CSV</Button><Button size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden />Add entry</Button></> : undefined}
        exportName={`cash-book-${account.name}`}
        empty={{ title: "No entries yet", text: "Add an entry by hand or import a bank statement CSV.", action: manage && account.active ? <Button onClick={() => setAdding(true)}>Add entry</Button> : undefined }}
      />
      {adding && <EntryForm account={account} onClose={() => setAdding(false)} />}
      {importing && <ImportDialog account={account} onClose={() => setImporting(false)} />}
      {voiding && <ReasonDialog title="Void this entry" text={`${voiding.description}: ${money(voiding.amount)}. It stays in the list, struck through, and no longer counts in the balance.`} busy={voidM.isPending} onClose={() => setVoiding(null)} onConfirm={(r) => voidM.mutate(r)} />}
    </>
  );
}

/* ------------------------------------------------------------------ reconciliation */

function Reconcile({ account }: { account: Account }) {
  const { manage } = useFinanceRights();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [FIN, "bank", "reconcile", account.id], queryFn: () => api.get<Recon>(`${FIN}/bank/reconcile?accountId=${account.id}`) });
  const [closing, setClosing] = React.useState("");
  const match = useMutation({
    mutationFn: (a: { id: string; type: string; docId: string }) => api.post(`${FIN}/bank/entries/${a.id}/match`, { type: a.type, id: a.docId }),
    onSuccess: () => { toast.success("Matched"); qc.invalidateQueries({ queryKey: [FIN] }); }, onError: (e) => toast.error(errText(e)),
  });
  if (q.isLoading) return <TabLoading cards={3} />;
  if (q.isError || !q.data) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  const a = q.data.account;
  const hasClosing = closing.trim() !== "" && !Number.isNaN(Number(closing));
  const diff = hasClosing ? Math.round((Number(closing) - a.balance) * 100) / 100 : null;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Book balance" value={money(a.balance)} icon={<Wallet className="h-5 w-5" />} hint="Opening balance plus all entries" />
        <Stat label="Matched balance" value={money(a.reconciledBalance)} tone="green" hint="Counting only matched lines" />
        <Stat label="Not matched" value={money(a.unreconciledTotal)} tone="amber" hint={`${a.unreconciledCount} line${a.unreconciledCount === 1 ? "" : "s"}`} />
        <Card className="p-5">
          <label htmlFor="closing" className="text-sm text-muted">Statement closing balance (₹)</label>
          <Input id="closing" className="mt-2" inputMode="decimal" value={closing} onChange={(e) => setClosing(e.target.value)} placeholder="From your bank statement" />
          {diff !== null && <p className={`mt-2 text-xs font-medium ${diff === 0 ? "text-ok" : "text-bad"}`}>{diff === 0 ? "Matches the book balance" : `Difference to the book: ${money(diff)}`}</p>}
        </Card>
      </div>
      <Card>
        <CardHeader title="Lines to match" subtitle="Candidates have the same amount and a date within 5 days." />
        {q.data.items.length === 0 ? <TabEmpty title="Everything is matched" text="There are no unmatched lines in this account." /> : (
          <ul className="divide-y divide-line px-2 pb-2">
            {q.data.items.map((e) => (
              <li key={e.id} className="grid gap-3 px-3 py-3 text-sm md:grid-cols-2">
                <div><p className="font-medium">{e.description}</p><p className="text-xs text-muted">{fmtDate(e.entryDate)}{e.reference && ` · ${e.reference}`}</p><p className={e.amount < 0 ? "" : "text-ok"}>{e.amount < 0 ? `Out ${money(-e.amount)}` : `In ${money(e.amount)}`}</p></div>
                <div>
                  {e.candidates.length === 0 ? <p className="text-xs text-muted">No matching payment, expense or bill found.</p> : (
                    <ul className="space-y-1.5">{e.candidates.map((c) => (
                      <li key={`${c.type}${c.id}`} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2"><span className="min-w-0 truncate text-xs"><Badge className="mr-1.5">{c.type.toLowerCase()}</Badge>{c.label} · {fmtDate(c.date)}</span>
                        {manage && <Button size="sm" variant="secondary" loading={match.isPending && match.variables?.id === e.id && match.variables.docId === c.id} onClick={() => match.mutate({ id: e.id, type: c.type, docId: c.id })}><Link2 className="h-4 w-4" aria-hidden />Match</Button>}</li>
                    ))}</ul>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <MatchedList account={account} />
    </div>
  );
}

/** Matched lines, with Unmatch (lines created by a payment are linked to it and cannot be unmatched here). */
function MatchedList({ account }: { account: Account }) {
  const { manage } = useFinanceRights();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [FIN, "bank", "entries", account.id, "matched"], queryFn: () => api.get<{ items: Entry[] }>(`${FIN}/bank/entries?accountId=${account.id}&status=reconciled`).then((r) => r.items.slice(0, 50)) });
  const un = useMutation({ mutationFn: (id: string) => api.post(`${FIN}/bank/entries/${id}/unmatch`, {}), onSuccess: () => { toast.success("Unmatched"); qc.invalidateQueries({ queryKey: [FIN] }); }, onError: (e) => toast.error(errText(e)) });
  if (!q.data?.length) return null;
  return (
    <Card>
      <CardHeader title="Recently matched" subtitle="The latest 50" />
      <ul className="divide-y divide-line px-2 pb-2">
        {q.data.map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
            <div><p className="font-medium">{e.description}</p><p className="text-xs text-muted">{fmtDate(e.entryDate)} · {money(e.amount)} · matched to {e.matchedType.toLowerCase()}</p></div>
            {manage && e.source !== "PAYMENT" && <Button size="sm" variant="ghost" loading={un.isPending && un.variables === e.id} onClick={() => un.mutate(e.id)}><Link2Off className="h-4 w-4" aria-hidden />Unmatch</Button>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ------------------------------------------------------------------ page */

export function BankCash() {
  const { manage } = useFinanceRights();
  const q = useQuery({ queryKey: [FIN, "bank", "accounts"], queryFn: () => api.get<{ items: Account[] }>(`${FIN}/bank/accounts`).then((r) => r.items) });
  const [accountId, setAccountId] = React.useState("");
  const [view, setView] = React.useState<"book" | "reconcile">("book");
  const [form, setForm] = React.useState<{ account: Account | null } | null>(null);
  if (q.isLoading) return <TabLoading cards={3} />;
  if (q.isError || !q.data) return <TabError message={errText(q.error)} onRetry={() => q.refetch()} />;
  const accounts = q.data;
  if (accounts.length === 0) return (
    <>
      <TabEmpty title="No bank or cash accounts yet" text="Add a bank account or a cash book to record money in and out, import statements and reconcile." action={manage ? <Button onClick={() => setForm({ account: null })}>Add account</Button> : undefined} />
      {form && <AccountForm account={null} onClose={() => setForm(null)} />}
    </>
  );
  const current = accounts.find((a) => a.id === accountId) ?? accounts.find((a) => a.active) ?? accounts[0]!;
  const total = accounts.filter((a) => a.active).reduce((s, a) => s + a.balance, 0);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Cash in hand across active accounts: <span className="font-semibold text-ink">{money(total)}</span></p>
        {manage && <Button size="sm" variant="secondary" onClick={() => setForm({ account: null })}><Plus className="h-4 w-4" aria-hidden />Add account</Button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="radiogroup" aria-label="Account">
        {accounts.map((a) => (
          <button key={a.id} role="radio" aria-checked={a.id === current.id} onClick={() => setAccountId(a.id)}
            className={`rounded-2xl border p-4 text-left transition-colors ${a.id === current.id ? "border-brand bg-brand-soft" : "border-line bg-surface hover:bg-surface2"}`}>
            <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{a.name}</span><span className="flex items-center gap-1">{!a.active && <Badge>Inactive</Badge>}<Badge tone={a.kind === "CASH" ? "amber" : "blue"}>{a.kind === "CASH" ? "Cash" : "Bank"}</Badge></span></div>
            <p className="mt-2 text-xl font-semibold">{money(a.balance)}</p>
            <p className="text-xs text-muted">{a.unreconciledCount ? `${a.unreconciledCount} not matched` : "All matched"}</p>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={[{ id: "book" as const, label: "Cash book" }, { id: "reconcile" as const, label: "Reconcile", count: current.unreconciledCount }]} value={view} onChange={setView} />
        {manage && <Button size="sm" variant="ghost" onClick={() => setForm({ account: current })}>Edit account</Button>}
      </div>
      {view === "book" ? <CashBook key={current.id} account={current} /> : <Reconcile key={current.id} account={current} />}
      {form && <AccountForm account={form.account} onClose={() => setForm(null)} />}
    </div>
  );
}
