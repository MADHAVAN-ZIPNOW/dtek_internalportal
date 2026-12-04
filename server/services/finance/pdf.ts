/**
 * Server-side HTML to PDF with a real browser engine (puppeteer-core driving Chrome / Chromium / Edge), so the PDF is exactly what the on-screen
 * preview shows. One browser is started lazily and reused; renders run one or two at a time so a small server is not overwhelmed.
 *
 * Which browser: CHROME_PATH if set, else the usual install locations (Docker image installs chromium at /usr/bin/chromium).
 */
import { existsSync } from "node:fs";
import type { Browser } from "puppeteer-core";
import { HttpError } from "@/lib/api";

const CANDIDATES = [
  "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
];

export function findBrowser(): string | null {
  const env = process.env.CHROME_PATH;
  if (env && existsSync(env)) return env;
  return CANDIDATES.find((p) => existsSync(p)) ?? null;
}

const g = globalThis as unknown as { __pdfBrowser?: Promise<Browser>; __pdfIdle?: NodeJS.Timeout; __pdfActive?: number };

async function browser(): Promise<Browser> {
  if (g.__pdfBrowser) {
    const b = await g.__pdfBrowser.catch(() => null);
    if (b?.connected) return b;
    g.__pdfBrowser = undefined;
  }
  const executablePath = findBrowser();
  if (!executablePath) throw new HttpError(503, "PDF export needs Chrome or Chromium on the server. Set CHROME_PATH, or use Print and choose Save as PDF.");
  const puppeteer = await import("puppeteer-core");
  g.__pdfBrowser = puppeteer.launch({
    executablePath, headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--font-render-hinting=none", "--no-first-run"],
  });
  return g.__pdfBrowser;
}

/** A tiny queue: at most MAX renders at the same time, the rest wait their turn. */
const MAX = 2;
const waiters: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  g.__pdfActive ??= 0;
  if (g.__pdfActive >= MAX) await new Promise<void>((res) => waiters.push(res));
  g.__pdfActive++;
  try { return await fn(); }
  finally { g.__pdfActive--; waiters.shift()?.(); }
}

function closeWhenIdle() {
  clearTimeout(g.__pdfIdle);
  // free the memory (a browser is ~150 MB) when nobody has asked for a PDF for a while
  g.__pdfIdle = setTimeout(async () => {
    if ((g.__pdfActive ?? 0) > 0) return closeWhenIdle();
    const b = await g.__pdfBrowser?.catch(() => null);
    g.__pdfBrowser = undefined;
    await b?.close().catch(() => undefined);
  }, 120_000);
  g.__pdfIdle.unref?.();
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export type PdfOptions = {
  /** Printed bottom-left of every page, next to "Page x of y" (for example "This is a computer-generated invoice"). */
  footerText?: string;
  landscape?: boolean;
  /** Hide the page number. */
  noPageNumbers?: boolean;
};

/** A4 PDF of a complete HTML document. The HTML decides the look; this only adds the footer, margins and page numbers. */
export async function htmlToPdf(html: string, opts: PdfOptions = {}): Promise<Buffer> {
  return slot(async () => {
    const b = await browser();
    const page = await b.newPage();
    try {
      // Never let the page reach the network or local files: the HTML is ours, and images are inlined as data URIs.
      await page.setRequestInterception(true);
      page.on("request", (req) => { const u = req.url(); (u.startsWith("data:") || u === "about:blank" ? req.continue() : req.abort()).catch?.(() => undefined); });
      await page.setJavaScriptEnabled(false);
      await page.setContent(html, { waitUntil: "load", timeout: 20_000 });
      await page.emulateMediaType("print");
      const footer = `<div style="width:100%;font-family:Inter,Roboto,Arial,sans-serif;font-size:7.5px;color:#80868b;padding:0 14mm;display:flex;justify-content:space-between"><span>${esc(opts.footerText ?? "")}</span><span>${opts.noPageNumbers ? "" : 'Page <span class="pageNumber"></span> of <span class="totalPages"></span>'}</span></div>`;
      const pdf = await page.pdf({
        format: "A4", landscape: opts.landscape, printBackground: true, preferCSSPageSize: false,
        margin: { top: "12mm", bottom: "16mm", left: "0", right: "0" },
        displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: footer, timeout: 30_000,
      });
      return Buffer.from(pdf);
    } finally {
      await page.close().catch(() => undefined);
      closeWhenIdle();
    }
  });
}
