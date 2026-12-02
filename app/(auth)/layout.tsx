import { Brand } from "@/components/layout/shell";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" aria-hidden />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-fuchsia-300/20 blur-3xl" aria-hidden />
        <div className="relative flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 text-lg font-bold backdrop-blur">N</span><span className="text-lg font-semibold">Nexora Technologies</span></div>
        <div className="relative max-w-md">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">Everything you need for work, in one place.</h1>
          <p className="mt-4 text-lg text-white/80">Leave, payslips, IT help, policies and your people. One sign-in, one search, always up to date.</p>
          <ul className="mt-8 space-y-3 text-sm text-white/90">
            {["Apply for leave and track approvals in seconds", "Raise IT and HR requests with live status", "Find anyone, any policy, any answer with Ctrl K"].map((t) => (
              <li key={t} className="flex items-center gap-3"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/25 text-xs">✓</span>{t}</li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/60">© {new Date().getFullYear()} Nexora Technologies · Internal use only</p>
      </aside>
      <main className="flex items-center justify-center bg-bg p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Brand /></div>
          {children}
        </div>
      </main>
    </div>
  );
}
