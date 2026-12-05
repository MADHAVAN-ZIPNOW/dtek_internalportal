"use client";
import * as React from "react";
import { Sparkles, X, SendHorizontal, Loader2 } from "lucide-react";
import { Button, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; text: string; error?: boolean };
type Status = { ready: boolean; isAdmin: boolean; managedIn: string | null; active: string | null; accounts: string[]; left: number; limit: number };

const IDEAS = ["How many leave days do I have left?", "What can my role do in this portal?", "Which holidays are coming up?", "How do I raise an IT ticket?"];

/** Floating assistant: answers about the portal and the signed-in person's own data (read-only; permissions enforced on the server). */
/** Small, safe formatter for the assistant's replies: **bold**, `code` and "- " bullets. Plain React nodes only, never raw HTML. */
function inline(t: string): React.ReactNode[] {
  return t.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? <strong key={i} className="font-semibold">{p.slice(2, -2)}</strong>
    : p.startsWith("`") && p.endsWith("`") ? <span key={i} className="font-medium">{p.slice(1, -1)}</span> : <React.Fragment key={i}>{p}</React.Fragment>);
}
function RichText({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { blocks.push(<ul key={`l${blocks.length}`} className="my-1 list-disc space-y-0.5 pl-5">{list.map((x, i) => <li key={i}>{inline(x)}</li>)}</ul>); list = []; } };
  text.split(/\r?\n/).forEach((line) => {
    const m = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (m) { list.push(m[1]!); return; }
    flush();
    const h = line.replace(/^#{1,6}\s+/, "").trim();
    if (h) blocks.push(<p key={`p${blocks.length}`} className="[&:not(:first-child)]:mt-2">{inline(h)}</p>);
  });
  flush();
  return <>{blocks}</>;
}

export function Assistant() {
  const [open, setOpen] = React.useState(false);
  const [msgs, setMsgs] = React.useState<Msg[]>([]);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [st, setSt] = React.useState<Status | null>(null);
  const end = React.useRef<HTMLDivElement>(null);

  const load = React.useCallback(() => api.get<Status>("/api/assistant/status").then(setSt).catch(() => {}), []);
  React.useEffect(() => { if (open) load(); }, [open, load]);
  React.useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, busy]);

  async function send(q: string) {
    const message = q.trim();
    if (!message || busy) return;
    const history = msgs.filter((m) => !m.error).map(({ role, text }) => ({ role, text }));
    setMsgs((m) => [...m, { role: "user", text: message }]); setText(""); setBusy(true);
    try {
      const r = await api.post<{ answer: string; left: number; limit: number }>("/api/assistant/chat", { message, history });
      setMsgs((m) => [...m, { role: "assistant", text: r.answer }]);
      setSt((s) => (s ? { ...s, left: r.left, limit: r.limit } : s));
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", text: e instanceof Error ? e.message : "Something went wrong.", error: true }]);
    } finally { setBusy(false); }
  }
  async function pick(account: string) {
    try { await api.put("/api/assistant/account", { account }); setSt((s) => (s ? { ...s, active: account } : s)); } catch { /* shown by status reload */ load(); }
  }

  return (
    <>
      {!open && (
        <button onClick={() => setOpen(true)} aria-label="Open assistant" className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 flex h-12 items-center gap-2 rounded-full bg-brand px-3.5 text-sm font-medium sm:bottom-5 sm:right-5 sm:px-4 text-white shadow-lg hover:bg-brand-strong dark:text-[#0b0e17]">
          <Sparkles className="h-5 w-5" /> <span className="max-sm:sr-only">Ask Claude</span>
        </button>
      )}
      {open && (
        <div className="sheet-up fixed inset-0 z-50 flex flex-col overflow-hidden bg-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[min(620px,calc(100dvh-40px))] sm:w-[400px] sm:rounded-2xl sm:border sm:border-line sm:p-0 sm:shadow-2xl" role="dialog" aria-label="Assistant">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="flex items-center gap-2 font-semibold text-ink"><Sparkles className="h-4 w-4 text-brand" /> Ask Claude</div>
            <button onClick={() => setOpen(false)} aria-label="Close" className="rounded-md p-1 text-muted hover:bg-surface2"><X className="h-4 w-4" /></button>
          </div>
          {st?.isAdmin && st.managedIn && <div className="border-b border-line bg-surface2 px-4 py-2 text-xs text-muted">The Claude account and its limits are managed in {st.managedIn}.</div>}
          {st?.isAdmin && st.accounts.length > 0 && (
            <div className="flex items-center gap-2 border-b border-line bg-surface2 px-4 py-2 text-xs text-muted">
              Claude account for everyone:
              <Select className="h-8 w-auto flex-1 text-xs" value={st.active ?? ""} onChange={(e) => pick(e.target.value)}>{st.accounts.map((a) => <option key={a} value={a}>{a}</option>)}</Select>
            </div>
          )}
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {st && !st.ready && <p className="rounded-lg bg-surface2 p-3 text-sm text-muted">The assistant is not set up yet. An admin must add a Claude account in the server settings.</p>}
            {msgs.length === 0 && st?.ready && (
              <div className="space-y-2">
                <p className="text-sm text-muted">Ask about the portal, your role, or your own leave, attendance, tickets and documents. I can only read what your login can see.</p>
                {IDEAS.map((i) => <button key={i} onClick={() => send(i)} className="block w-full rounded-lg border border-line px-3 py-2 text-left text-sm text-ink hover:bg-surface2">{i}</button>)}
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={cn("max-w-[92%] break-words rounded-2xl px-3 py-2 text-sm leading-relaxed", m.role === "user" ? "ml-auto bg-brand text-white dark:text-[#0b0e17]" : m.error ? "bg-bad/10 text-bad" : "bg-surface2 text-ink")}>{m.role === "user" || m.error ? <span className="whitespace-pre-wrap">{m.text}</span> : <RichText text={m.text} />}</div>
            ))}
            {busy && <div className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Thinking…</div>}
            <div ref={end} />
          </div>
          <form className="border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <div className="flex items-end gap-2">
              <Textarea rows={1} value={text} maxLength={2000} placeholder="Ask a question…" className="max-h-28 min-h-10 resize-none py-2" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }} />
              <Button type="submit" size="icon" disabled={busy || !text.trim() || !st?.ready} aria-label="Send"><SendHorizontal className="h-4 w-4" /></Button>
            </div>
            {st && <p className="mt-1.5 text-[11px] text-muted">{st.left} of {st.limit} questions left today. Answers can be wrong; check important details.</p>}
          </form>
        </div>
      )}
    </>
  );
}
