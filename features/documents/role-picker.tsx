"use client";
import { ROLE_OPTIONS } from "./types";

/** Checkbox group for audience roles. Empty selection means everyone. */
export function RolePicker({ value, onChange, legend = "Visible to" }: { value: string[]; onChange: (v: string[]) => void; legend?: string }) {
  const toggle = (r: string) => onChange(value.includes(r) ? value.filter((x) => x !== r) : [...value, r]);
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {ROLE_OPTIONS.map((r) => (
          <label key={r.value} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors ${value.includes(r.value) ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:bg-surface2"}`}>
            <input type="checkbox" className="sr-only" checked={value.includes(r.value)} onChange={() => toggle(r.value)} />{r.label}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">{value.length ? "Only these roles (and Super Admin) can see it." : "Nobody selected: everyone can see it."}</p>
    </fieldset>
  );
}
