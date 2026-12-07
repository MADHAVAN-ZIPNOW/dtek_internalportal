import { CalendarCheck, FileText, LifeBuoy, Lock, Users } from "lucide-react";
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
      <aside className="relative hidden overflow-hidden text-slate-800 lg:flex lg:flex-col lg:justify-between lg:p-12" style={{ background: "linear-gradient(160deg, #e8f1ff 0%, #f7faff 55%, #e3eeff 100%)" }}>
        {/* soft drifting colour and rising specks, in the company accent */}
        <div aria-hidden className="orb absolute -left-24 top-1/4 h-80 w-80 rounded-full blur-3xl" style={{ background: `${accent}26` }} />
        <div aria-hidden className="orb orb-b absolute -right-20 bottom-10 h-96 w-96 rounded-full blur-3xl" style={{ background: "#3b82f633" }} />
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i} className="particle particle-light absolute bottom-0 rounded-full" style={{ left: `${(i * 37 + 8) % 100}%`, width: 4 + (i % 4) * 2, height: 4 + (i % 4) * 2, "--dur": `${9 + (i % 5) * 2.5}s`, "--del": `${-(i * 1.7)}s` } as React.CSSProperties} />
          ))}
        </div>

        {/* wide screens: the banner fills the free space on the right and slowly pans across the picture */}
        <div aria-hidden className="banner-side auth-rise overflow-hidden rounded-3xl shadow-[0_24px_60px_-20px_rgba(37,99,235,0.5)] ring-1 ring-blue-200/70" style={{ "--d": "0.3s" } as React.CSSProperties}>
          <div className="banner-side-img" />
          <div className="banner-sweep" />
        </div>

        <div className="auth-rise relative flex items-center gap-3" style={{ "--d": "0s" } as React.CSSProperties}>
          <span className="logo-shine flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white shadow-lg" style={{ background: `linear-gradient(135deg, ${accent}, ${accent}aa)` }}>{initial}</span>
          <div className="min-w-0 leading-tight"><p className="line-clamp-2 break-words text-lg font-semibold tracking-tight text-slate-900">{name}</p><p className="text-xs uppercase tracking-[0.18em] text-slate-500">Employee Portal</p></div>
        </div>

        <div className="relative">
          {/* the company banner, brought to life: robots float, the rocket lifts off, light sweeps across */}
          <div className="auth-rise banner-wrap banner-top mb-8 overflow-hidden rounded-3xl shadow-[0_20px_50px_-20px_rgba(37,99,235,0.45)] ring-1 ring-blue-200/70" style={{ "--d": "0.1s" } as React.CSSProperties}>
            <div role="img" aria-label="Build, Learn, Innovate" className="banner-layer banner-base" />
            <div aria-hidden className="banner-layer banner-left" />
            <div aria-hidden className="banner-layer banner-right" />
            <div aria-hidden className="banner-sweep" />
          </div>

          <div className="max-w-lg">
            <h1 className="auth-rise text-[2.4rem] font-semibold leading-[1.1] tracking-tight text-slate-900" style={{ "--d": "0.2s" } as React.CSSProperties}>Everything for work,<br /><span className="text-shimmer-dark">in one secure place.</span></h1>
            <p className="auth-rise mt-4 max-w-md text-[16px] leading-relaxed text-slate-600" style={{ "--d": "0.3s" } as React.CSSProperties}>Sign in to manage your day at {name}: time off, payslips, requests and the people you work with.</p>
            <ul className="mt-7 grid gap-3">
              {POINTS.map(({ icon: Icon, title, text }, i) => (
                <li key={title} className="auth-slide group flex items-start gap-4" style={{ "--d": `${0.4 + i * 0.12}s` } as React.CSSProperties}>
                  <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm ring-1 ring-blue-100 transition-all duration-300 group-hover:scale-110" style={{ color: accent }}><Icon className="h-[18px] w-[18px]" aria-hidden /></span>
                  <span><span className="block text-[15px] font-medium text-slate-900">{title}</span><span className="block text-sm text-slate-500">{text}</span></span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <p className="relative text-xs text-slate-500">© {new Date().getFullYear()} {name} · Authorised employees only</p>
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
