"use client";
import * as React from "react";
import { Download } from "lucide-react";
import { Button, Modal } from "@/components/ui";

type Latest = { versionCode: number; versionName: string; url: string; notes?: string; required?: boolean };
type Native = { downloadAndInstall: (url: string) => void };
type State = "idle" | "downloading" | "installing" | "permission" | "error";

/**
 * Inside the Android app only (its browser tells us: "DTEKPortalApp/<versionCode>"): when a newer app version is published in /downloads/version.json,
 * show an "Update available" pop-up. The portal pages themselves always load fresh from the server, so most updates need NO reinstall;
 * this pop-up is only for the rare change to the app shell. In app v2+ "Update now" downloads inside the app (with progress) and opens Android's
 * install prompt; older shells fall back to a plain download link.
 */
export function AppUpdatePrompt() {
  const [latest, setLatest] = React.useState<Latest | null>(null);
  const [open, setOpen] = React.useState(false);
  const [state, setState] = React.useState<State>("idle");
  const [pct, setPct] = React.useState(0);
  const native = typeof window !== "undefined" ? (window as unknown as { DTEKApp?: Native }).DTEKApp : undefined;

  React.useEffect(() => {
    const m = /DTEKPortalApp\/(\d+)/.exec(navigator.userAgent);
    if (!m) return;
    const current = Number(m[1]);
    (window as unknown as { __dtekUpdate?: (s: State, p: number) => void }).__dtekUpdate = (s, p) => { setState(s); setPct(p); };
    fetch(`/downloads/version.json?t=${Date.now()}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { android?: Latest }) => {
        const a = j.android;
        if (!a || !(a.versionCode > current)) return;
        if (!a.required && sessionStorage.getItem("app-update-later") === String(a.versionCode)) return;
        setLatest(a); setOpen(true);
      })
      .catch(() => {});
  }, []);

  if (!latest) return null;
  const busy = state === "downloading" || state === "installing";
  const later = () => { if (latest.required || busy) return; sessionStorage.setItem("app-update-later", String(latest.versionCode)); setOpen(false); };
  const start = () => { setState("downloading"); setPct(0); native!.downloadAndInstall(latest.url); };
  const btn = "inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-strong dark:text-[#0b0e17]";
  return (
    <Modal
      open={open}
      onClose={later}
      title="Update available"
      footer={
        <>
          {!latest.required && <Button variant="secondary" onClick={later} disabled={busy}>Later</Button>}
          {native ? (
            <button type="button" onClick={start} disabled={busy} className={`${btn} disabled:opacity-60`}>
              <Download className="h-4 w-4" /> {state === "downloading" ? `Downloading ${pct}%` : state === "installing" ? "Opening installer…" : state === "error" ? "Try again" : "Update now"}
            </button>
          ) : (
            <a href={latest.url} className={btn}><Download className="h-4 w-4" /> Update now</a>
          )}
        </>
      }
    >
      <p className="text-sm text-ink">A new version of the DTEK Portal app is ready (<b>{latest.versionName}</b>).</p>
      {latest.notes && <p className="mt-2 text-sm text-muted">{latest.notes}</p>}
      {state === "downloading" && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-line"><div className="h-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div>
      )}
      {state === "permission" && <p className="mt-3 text-xs text-muted">Allow <b>Install unknown apps</b> for DTEK Portal in the screen that opened, go back, then tap <b>Update now</b> again.</p>}
      {state === "error" && <p className="mt-3 text-xs text-danger">The download failed. Check your connection and try again.</p>}
      {state !== "permission" && state !== "error" && (
        <p className="mt-3 text-xs text-muted">{native ? "It downloads here, then Android asks you to tap Install. " : "Tap Update now, open the downloaded file and tap Install. "}Your sign-in and data stay as they are.</p>
      )}
    </Modal>
  );
}
