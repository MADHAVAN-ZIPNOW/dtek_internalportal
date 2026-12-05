"use client";
import * as React from "react";
import { Download } from "lucide-react";
import { Button, Modal } from "@/components/ui";

type Latest = { versionCode: number; versionName: string; url: string; notes?: string; required?: boolean };

/**
 * Inside the Android app only (its browser tells us: "DTEKPortalApp/<versionCode>"): when a newer app version is published in /downloads/version.json,
 * show an "Update available" pop-up. The portal pages themselves always load fresh from the server, so most updates need NO reinstall;
 * this pop-up is only for the rare change to the app shell. The download opens in the phone's browser and installs over the old app.
 */
export function AppUpdatePrompt() {
  const [latest, setLatest] = React.useState<Latest | null>(null);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const m = /DTEKPortalApp\/(\d+)/.exec(navigator.userAgent);
    if (!m) return;
    const current = Number(m[1]);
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
  const later = () => { if (latest.required) return; sessionStorage.setItem("app-update-later", String(latest.versionCode)); setOpen(false); };
  return (
    <Modal
      open={open}
      onClose={later}
      title="Update available"
      footer={
        <>
          {!latest.required && <Button variant="secondary" onClick={later}>Later</Button>}
          <a href={latest.url} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-strong dark:text-[#0b0e17]"><Download className="h-4 w-4" /> Update now</a>
        </>
      }
    >
      <p className="text-sm text-ink">A new version of the DTEK Portal app is ready (<b>{latest.versionName}</b>).</p>
      {latest.notes && <p className="mt-2 text-sm text-muted">{latest.notes}</p>}
      <p className="mt-3 text-xs text-muted">Tap <b>Update now</b>, open the downloaded file and tap <b>Install</b>. Your sign-in and data stay as they are.</p>
    </Modal>
  );
}
