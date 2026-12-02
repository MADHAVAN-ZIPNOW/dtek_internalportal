"use client";
import * as React from "react";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

const GAP = 48;   // space between two pages (never visible: the window shows exactly one page)

/**
 * Nobody scrolls in this portal. Every screen is laid out as a row of pages that are exactly as tall as the window: whatever does not fit goes to the next page,
 * and the Previous / Next buttons at the bottom (or the arrow keys, or a swipe) move between them. It uses CSS multi-column layout, so every existing page works
 * without being rewritten; cards, list items and table rows are never cut in half (see `.paged` in globals.css).
 */
export function PagedMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const frame = React.useRef<HTMLDivElement>(null);
  const strip = React.useRef<HTMLDivElement>(null);
  const [height, setHeight] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [pages, setPages] = React.useState(1);
  const touch = React.useRef<{ x: number; y: number } | null>(null);

  const width = () => strip.current?.clientWidth ?? 0;
  const goTo = React.useCallback((n: number, smooth = true) => {
    const el = strip.current;
    if (!el) return;
    const target = Math.max(0, n) * (el.clientWidth + GAP);
    el.scrollTo({ left: target, behavior: smooth ? "smooth" : "instant" });
  }, []);

  // measure: the height of one page, and how many pages the content needs
  const measure = React.useCallback(() => {
    const f = frame.current, el = strip.current;
    if (!f || !el) return;
    const h = f.clientHeight;
    setHeight((old) => (Math.abs(old - h) > 1 ? h : old));
    const w = el.clientWidth;
    if (w > 0) {
      const n = Math.max(1, Math.round((el.scrollWidth + GAP) / (w + GAP)));
      setPages(n);
      const current = Math.round(el.scrollLeft / (w + GAP));
      setPage(Math.min(current, n - 1));
      if (current > n - 1) goTo(n - 1, false);
    }
  }, [goTo]);

  React.useEffect(() => {
    measure();
    const t = setInterval(measure, 350);              // content changes as data loads, tabs switch and lists grow
    window.addEventListener("resize", measure);
    return () => { clearInterval(t); window.removeEventListener("resize", measure); };
  }, [measure]);

  React.useEffect(() => { goTo(0, false); setPage(0); }, [pathname, goTo]);   // a new screen starts on its first page

  // keyboard: left and right arrows (not while typing or while a dialog is open)
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (document.querySelector('[role="dialog"]')) return;
      setPage((p) => { const n = Math.min(pages - 1, Math.max(0, p + (e.key === "ArrowRight" ? 1 : -1))); goTo(n); return n; });
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [pages, goTo]);

  const move = (d: number) => { const n = Math.min(pages - 1, Math.max(0, page + d)); setPage(n); goTo(n); };

  return (
    <main id="main" className="mx-auto flex w-full max-w-[1400px] flex-col px-4 sm:px-6" style={{ height: "calc(100dvh - 4rem)" }}>
      <div ref={frame} className="min-h-0 flex-1 pt-6">
        <div
          ref={strip}
          className="paged"
          style={{ height: Math.max(0, height - 24) }}
          onScroll={(e) => { const el = e.currentTarget; const n = Math.round(el.scrollLeft / (el.clientWidth + GAP)); setPage((p) => (p === n ? p : n)); }}
          onTouchStart={(e) => { const t = e.touches[0]!; touch.current = { x: t.clientX, y: t.clientY }; }}
          onTouchEnd={(e) => {
            const s = touch.current; touch.current = null;
            if (!s) return;
            const t = e.changedTouches[0]!;
            const dx = t.clientX - s.x, dy = t.clientY - s.y;
            if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
          }}
        >
          {children}
        </div>
      </div>
      <nav aria-label="Page navigation" className="flex h-16 shrink-0 items-center justify-between gap-3 border-t border-line">
        <button onClick={() => move(-1)} disabled={page <= 0} aria-label="Previous page"
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-medium transition-all hover:bg-surface2 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40">
          <ChevronLeft className="h-4 w-4" aria-hidden />Previous
        </button>
        <div className="flex items-center gap-2" role="group" aria-label="Pages">
          {pages <= 9 ? Array.from({ length: pages }, (_, i) => (
            <button key={i} onClick={() => { setPage(i); goTo(i); }} aria-label={`Go to page ${i + 1}`} aria-current={i === page}
              className={cn("h-2.5 rounded-full transition-all", i === page ? "w-7 bg-brand" : "w-2.5 bg-line hover:bg-muted")} />
          )) : null}
          <span className="ml-1 text-xs font-medium tabular-nums text-muted" aria-live="polite">Page {Math.min(page + 1, pages)} of {pages}</span>
        </div>
        <button onClick={() => move(1)} disabled={page >= pages - 1} aria-label="Next page"
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white shadow-sm transition-all hover:bg-brand-strong active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 dark:text-[#0b0e17]">
          Next<ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </nav>
    </main>
  );
}
