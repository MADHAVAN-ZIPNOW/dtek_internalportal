"use client";
import * as React from "react";
import { usePathname } from "next/navigation";

/** A thin brand-coloured bar across the top: starts the moment an internal link is clicked and finishes when the new page arrives. */
export function RouteProgress() {
  const path = usePathname();
  const [w, setW] = React.useState(0);          // 0 = hidden
  const [show, setShow] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const hide = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  const start = React.useCallback(() => {
    stop(); if (hide.current) clearTimeout(hide.current);
    setShow(true); setW(12);
    timer.current = setInterval(() => setW((x) => (x < 85 ? x + (90 - x) * 0.12 : x)), 200);
  }, []);

  React.useEffect(() => {   // the page changed: finish the bar
    if (!timer.current) return;
    stop(); setW(100);
    hide.current = setTimeout(() => { setShow(false); setW(0); }, 350);
  }, [path]);

  React.useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname === location.pathname) return;   // same-page links never change the path
      start();
    };
    document.addEventListener("click", click);
    return () => { document.removeEventListener("click", click); stop(); if (hide.current) clearTimeout(hide.current); };
  }, [start]);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px]" style={{ opacity: show ? 1 : 0, transition: "opacity 0.25s" }}>
      <div className="h-full rounded-r-full bg-[linear-gradient(90deg,var(--brand),color-mix(in_srgb,var(--brand)_55%,#c026d3))] shadow-[0_0_10px_var(--brand)]" style={{ width: `${w}%`, transition: w === 0 ? "none" : "width 0.25s ease-out" }} />
    </div>
  );
}
