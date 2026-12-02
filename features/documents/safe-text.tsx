import * as React from "react";

/**
 * A tiny, safe renderer for markdown-like text: #, ##, ### headings, "-" / "*" bullets, "1." lists, paragraphs, **bold**, *italic* and `code`.
 * It builds React elements from plain strings (React escapes text), so no HTML from the content is ever injected.
 */
function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("**")) out.push(<strong key={`${key}-${i++}`} className="font-semibold text-ink">{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={`${key}-${i++}`} className="rounded bg-surface2 px-1.5 py-0.5 text-[0.85em]">{t.slice(1, -1)}</code>);
    else out.push(<em key={`${key}-${i++}`}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function SafeText({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flushPara = () => { if (para.length) { const k = blocks.length; blocks.push(<p key={k} className="leading-relaxed">{inline(para.join(" "), `p${k}`)}</p>); para = []; } };
  const flushList = () => {
    if (!list) return;
    const k = blocks.length;
    const items = list.items.map((it, j) => <li key={j}>{inline(it, `l${k}-${j}`)}</li>);
    blocks.push(list.ordered ? <ol key={k} className="ml-5 list-decimal space-y-1">{items}</ol> : <ul key={k} className="ml-5 list-disc space-y-1">{items}</ul>);
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    const b = line.match(/^\s*[-*]\s+(.*)$/);
    const n = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if (h) {
      flushPara(); flushList();
      const k = blocks.length;
      const lvl = h[1]!.length;
      const cls = lvl === 1 ? "mt-2 text-xl font-semibold text-ink" : lvl === 2 ? "mt-2 text-lg font-semibold text-ink" : "mt-1 text-base font-semibold text-ink";
      blocks.push(React.createElement(`h${lvl + 1}`, { key: k, className: cls }, inline(h[2]!, `h${k}`)));
    } else if (b || n) {
      flushPara();
      const ordered = !!n;
      if (list && list.ordered !== ordered) flushList();
      list = list ?? { ordered, items: [] };
      list.items.push((b ?? n)![1]!);
    } else { flushList(); para.push(line.trim()); }
  }
  flushPara(); flushList();
  return <div className={`space-y-3 text-sm text-ink/90 ${className ?? ""}`}>{blocks}</div>;
}
