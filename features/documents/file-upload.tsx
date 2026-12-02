"use client";
import * as React from "react";
import { Paperclip, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { uploadFile } from "@/lib/client";
import { Button } from "@/components/ui";

export type Uploaded = { url: string; name: string; size: number };

/** Single file picker that uploads straight away through /api/files. */
export function FileUpload({ value, onChange, accept, label = "Choose file" }: { value: Uploaded | null; onChange: (f: Uploaded | null) => void; accept?: string; label?: string }) {
  const ref = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  async function pick(f?: File) {
    if (!f) return;
    setBusy(true);
    try { onChange(await uploadFile(f)); } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed."); } finally { setBusy(false); if (ref.current) ref.current.value = ""; }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input ref={ref} type="file" accept={accept} className="sr-only" aria-label={label} onChange={(e) => pick(e.target.files?.[0])} />
      <Button type="button" variant="secondary" size="sm" onClick={() => ref.current?.click()} disabled={busy}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}{value ? "Replace file" : label}
      </Button>
      {value && (
        <span className="inline-flex items-center gap-1 rounded-full bg-surface2 px-2.5 py-1 text-xs text-ink">
          {value.name}
          <button type="button" aria-label="Remove file" onClick={() => onChange(null)} className="text-muted hover:text-ink"><X className="h-3.5 w-3.5" /></button>
        </span>
      )}
    </div>
  );
}
