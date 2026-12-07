"use client";
import * as React from "react";

/** Numbers climb up to their value when they appear. Anything that is not a plain number is shown as it is. */
export function CountUp({ value }: { value: React.ReactNode }) {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value : null;
  const m = text ? /^(\D*)(\d[\d,]*)(\.\d+)?(\D*)$/.exec(text) : null;
  const target = m ? Number((m[2] + (m[3] ?? "")).replace(/,/g, "")) : NaN;
  const dec = m?.[3] ? m[3].length - 1 : 0;
  const [n, setN] = React.useState(0);
  React.useEffect(() => {
    if (!Number.isFinite(target)) return;
    const ms = window.matchMedia("(prefers-reduced-motion: reduce)").matches || target === 0 ? 1 : 700;
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => { const p = Math.min(1, (t - t0) / ms); setN(target * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  if (!m || !Number.isFinite(target)) return <>{value}</>;
  const shown = n.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: m[2].includes(",") });
  return <span className="tabular-nums">{m[1]}{shown}{m[4]}</span>;
}
