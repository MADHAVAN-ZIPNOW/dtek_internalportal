import { CalendarCheck, CheckCircle2, FileText, LifeBuoy, Lock, PartyPopper, Receipt, Users } from "lucide-react";
import { db } from "@/lib/db";

/** Company name and accent colour come from Admin → System settings, so this page always carries your own branding. */
async function brand() {
  try {
    const rows = await db.systemSetting.findMany({ where: { key: { in: ["brand.name", "brand.accent"] } } });
    const get = (k: string) => rows.find((r) => r.key === k)?.value?.trim();
    const accent = /^#[0-9a-fA-F]{6}$/.test(get("brand.accent") ?? "") ? get("brand.accent")! : "#4f46e5";
    return { name: get("brand.name") || "Employee Portal", accent };
  } catch {
    return { name: "Employee Portal", accent: "#4f46e5" };
  }
}

/** Live-looking cards that float, appear and fade in a loop on the sign-in panel (pure CSS, no image or GIF file to download). */
const CARDS = [
  { icon: CheckCircle2, title: "Leave approved", text: "Your manager approved 2 days", tone: "#34d399" },
  { icon: Receipt, title: "Payslip ready", text: "This month's payslip is available", tone: "#fbbf24" },
  { icon: LifeBuoy, title: "Ticket resolved", text: "IT fixed your VPN access", tone: "#60a5fa" },
  { icon: PartyPopper, title: "Team event Friday", text: "Lunch together at 1 pm", tone: "#f472b6" },
];

const POINTS = [
  { icon: CalendarCheck, title: "Leave, attendance and approvals", text: "Apply in seconds and follow every request to a decision." },
  { icon: FileText, title: "Payslips, policies and documents", text: "Your records and company policies, always in one place." },
  { icon: LifeBuoy, title: "IT and HR help with live status", text: "Raise a request and see who is working on it." },
  { icon: Users, title: "Your people, your organisation", text: "Find anyone and see how teams fit together." },
];

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const { name, accent } = await brand();
  const initial = name.slice(0, 1).toUpperCase();
  return (
    <div className="grid min-h-screen bg-bg lg:grid-cols-[1.1fr_1fr]" style={{ "--brand": accent, "--brand-strong": accent } as React.CSSProperties}>
      <aside className="relative hidden overflow-hidden bg-[#070b1c] text-white lg:flex lg:flex-col lg:justify-between lg:p-14">
        {/* soft colour glows and a faint grid, all in the company accent */}
        <div aria-hidden className="absolute inset-0" style={{ background: `radial-gradient(60% 50% at 15% 0%, ${accent}66 0%, transparent 70%), radial-gradient(55% 45% at 100% 100%, ${accent}40 0%, transparent 70%)` }} />
        <div aria-hidden className="orb absolute -left-24 top-1/4 h-80 w-80 rounded-full blur-3xl" style={{ background: `${accent}55` }} />
        <div aria-hidden className="orb orb-b absolute -right-20 bottom-10 h-96 w-96 rounded-full blur-3xl" style={{ background: `${accent}40` }} />
        <div aria-hidden className="grid-pan absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)", backgroundSize: "48px 48px", maskImage: "radial-gradient(ellipse at 30% 30%, #000 20%, transparent 75%)", WebkitMaskImage: "radial-gradient(ellipse at 30% 30%, #000 20%, transparent 75%)" }} />

        {/* rising glowing particles */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          {Array.from({ length: 16 }, (_, i) => (
            <span key={i} className="particle absolute bottom-0 rounded-full bg-white" style={{ left: `${(i * 37 + 8) % 100}%`, width: 3 + (i % 4) * 2, height: 3 + (i % 4) * 2, "--dur": `${9 + (i % 5) * 2.5}s`, "--del": `${-(i * 1.7)}s` } as React.CSSProperties} />
          ))}
        </div>
        {/* floating notification cards (wide screens) */}
        <div aria-hidden className="pointer-events-none absolute right-10 top-1/2 hidden w-64 -translate-y-1/2 min-[1500px]:block">
          {CARDS.map(({ icon: Icon, title, text, tone }, i) => (
            <div key={title} className="notif-card absolute inset-x-0 flex items-center gap-3 rounded-2xl bg-white/10 p-3.5 ring-1 ring-white/20 backdrop-blur-md" style={{ "--i": i, "--tone": tone } as React.CSSProperties}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `${tone}30`, color: tone }}><Icon className="h-5 w-5" /></span>
              <span className="min-w-0"><span className="block text-sm font-semibold text-white">{title}</span><span className="block truncate text-xs text-white/60">{text}</span></span>
            </div>
          ))}
        </div>

        <div className="auth-rise relative flex items-center gap-3" style={{ "--d": "0s" } as React.CSSProperties}>
          <span className="logo-shine flex h-11 w-11 items-center justify-center rounded-xl text-lg font-bold shadow-lg ring-1 ring-white/20" style={{ background: `linear-gradient(135deg, ${accent}, ${accent}aa)` }}>{initial}</span>
          <div className="min-w-0 leading-tight"><p className="line-clamp-2 break-words text-lg font-semibold tracking-tight">{name}</p><p className="text-xs uppercase tracking-[0.18em] text-white/50">Employee Portal</p></div>
        </div>

        <div className="relative max-w-lg">
          <h1 className="auth-rise text-[2.6rem] font-semibold leading-[1.1] tracking-tight" style={{ "--d": "0.1s" } as React.CSSProperties}>Everything for work,<br /><span className="text-shimmer">in one secure place.</span></h1>
          <p className="auth-rise mt-5 max-w-md text-[17px] leading-relaxed text-white/70" style={{ "--d": "0.2s" } as React.CSSProperties}>Sign in to manage your day at {name}: time off, payslips, requests and the people you work with.</p>
          <ul className="mt-10 grid gap-5">
            {POINTS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="auth-slide group flex items-start gap-4" style={{ "--d": `${0.35 + i * 0.12}s` } as React.CSSProperties}>
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] ring-1 ring-white/15 backdrop-blur transition-all duration-300 group-hover:scale-110 group-hover:bg-white/15"><Icon className="h-[18px] w-[18px] text-white/90" aria-hidden /></span>
                <span><span className="block text-[15px] font-medium">{title}</span><span className="block text-sm text-white/55">{text}</span></span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/45">© {new Date().getFullYear()} {name} · Authorised employees only</p>
      </aside>

      <main className="relative flex items-center justify-center p-6 sm:p-10">
        <div aria-hidden className="absolute inset-x-0 top-0 h-48 lg:hidden" style={{ background: `linear-gradient(180deg, ${accent}22, transparent)` }} />
        <div className="auth-card relative w-full max-w-[420px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl text-base font-bold text-white shadow-md" style={{ background: `linear-gradient(135deg, ${accent}, ${accent}aa)` }}>{initial}</span>
            <div className="leading-tight"><p className="font-semibold tracking-tight">{name}</p><p className="text-xs text-muted">Employee Portal</p></div>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-8 shadow-2xl shadow-black/[0.06] sm:p-10">{children}</div>
          <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-muted"><Lock className="h-3.5 w-3.5" aria-hidden />Secure sign-in. Your session ends after a period of inactivity.</p>
        </div>
      </main>
    </div>
  );
}
