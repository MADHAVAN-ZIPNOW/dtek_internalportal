"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, ChevronDown, ChevronsLeft, ChevronsRight, LogOut, Menu, Moon, Search, Sun, User as UserIcon, Settings, X } from "lucide-react";
import { toast } from "sonner";
import { NAV } from "@/lib/nav";
import { can, ROLE_LABEL } from "@/lib/rbac";
import { cn, timeAgo } from "@/lib/utils";
import { api } from "@/lib/client";
import { Avatar, Badge } from "@/components/ui";
import { useUser } from "@/components/providers";
import { CommandPalette } from "@/components/layout/command-palette";
import { PagedMain } from "@/components/layout/paged-main";
import { RouteProgress } from "@/components/layout/route-progress";

type Notif = { id: string; title: string; body: string; href: string; read: boolean; createdAt: string };

export function Brand({ compact, name = "Nexora" }: { compact?: boolean; name?: string }) {
  return (
    <Link href="/dashboard" title={name} className="flex min-w-0 items-center gap-2.5 px-1">
      <span className="logo-shine flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base font-bold text-white shadow-md transition-transform duration-300 hover:rotate-6 hover:scale-105"
        style={{ background: "linear-gradient(135deg, var(--brand), color-mix(in srgb, var(--brand) 65%, #000))" }}>{name.slice(0, 1).toUpperCase()}</span>
      {!compact && <span className="min-w-0 leading-tight"><span className={cn("line-clamp-2 break-words font-semibold tracking-tight", name.length > 24 ? "text-[13px]" : "text-[15px]")}>{name}</span><span className="block text-[11px] text-muted">Employee Portal</span></span>}
    </Link>
  );
}

function Sidebar({ collapsed, onNavigate, hidden = [] }: { collapsed: boolean; onNavigate?: () => void; hidden?: string[] }) {
  const user = useUser();
  const path = usePathname();
  const sections = NAV.map((s) => ({ ...s, items: s.items.filter((i) => (!i.need || can(user.roles, i.need)) && !hidden.includes(i.href)) })).filter((s) => s.items.length);
  const isActive = (href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/"));
  const activeTitle = sections.find((s) => s.items.some((i) => isActive(i.href)))?.title ?? sections[0]?.title ?? null;
  // an accordion: one section open at a time (the one you are in), so the menu always fits and never needs scrolling
  const [picked, setPicked] = React.useState<string | null>(null);
  React.useEffect(() => setPicked(null), [path]);
  const openTitle = picked ?? activeTitle;
  return (
    <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
      {sections.map((s) => {
        const shut = !collapsed && openTitle !== s.title;
        return (
          <div key={s.title}>
            {!collapsed && (
              <button onClick={() => setPicked(openTitle === s.title ? "" : s.title)} aria-expanded={!shut}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted hover:text-ink">
                {s.title}<ChevronDown className={cn("h-3.5 w-3.5 transition-transform", shut && "-rotate-90")} aria-hidden />
              </button>
            )}
            {!shut && (
              <ul className="space-y-0.5 pb-1">
                {s.items.map((i) => {
                  const active = isActive(i.href);
                  return (
                    <li key={i.href}>
                      <Link href={i.href} onClick={onNavigate} title={collapsed ? i.label : undefined} aria-current={active ? "page" : undefined}
                        className={cn("nav-item group relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-all duration-200", active ? "bg-brand-soft text-brand" : "text-muted hover:bg-surface2 hover:text-ink", collapsed && "justify-center")}>
                        {active && <span aria-hidden className="nav-bar absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-brand" />}
                        <i.icon className="h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110" aria-hidden />
                        {!collapsed && <span className="truncate">{i.label}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}

function Notifications() {
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const { data } = useQuery({ queryKey: ["notifications", "bell"], queryFn: () => api.get<{ items: Notif[]; unread: number }>("/api/notifications?size=6"), refetchInterval: 20_000 });   // polling; swap for a websocket later
  const router = useRouter();
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", f);
    return () => document.removeEventListener("mousedown", f);
  }, []);
  const markAll = async () => { await api.post("/api/notifications/read-all"); qc.invalidateQueries({ queryKey: ["notifications"] }); };
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-label={`Notifications${data?.unread ? `, ${data.unread} unread` : ""}`} aria-expanded={open} className="relative rounded-lg p-2 text-muted hover:bg-surface2 hover:text-ink">
        <Bell className={cn("h-5 w-5", !!data?.unread && "bell-ring")} />
        {!!data?.unread && <span className="badge-pulse absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-bad px-1 text-[10px] font-bold text-white">{data.unread > 9 ? "9+" : data.unread}</span>}
      </button>
      {open && (
        <div className="pop absolute right-0 z-40 mt-2 w-[min(92vw,380px)] max-sm:fixed max-sm:inset-x-3 max-sm:top-[3.75rem] max-sm:w-auto overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <span className="text-sm font-semibold">Notifications</span>
            <button onClick={markAll} className="text-xs font-medium text-brand hover:underline">Mark all read</button>
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {!data?.items.length && <li className="px-4 py-8 text-center text-sm text-muted">You are all caught up.</li>}
            {data?.items.map((n) => (
              <li key={n.id}>
                <button onClick={async () => { setOpen(false); await api.post(`/api/notifications/${n.id}/read`).catch(() => undefined); qc.invalidateQueries({ queryKey: ["notifications"] }); if (n.href) router.push(n.href); }}
                  className={cn("flex w-full gap-3 border-b border-line px-4 py-3 text-left last:border-0 hover:bg-surface2", !n.read && "bg-brand-soft/50")}>
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-brand")} aria-hidden />
                  <span className="min-w-0"><span className="block truncate text-sm font-medium">{n.title}</span>{n.body && <span className="block truncate text-xs text-muted">{n.body}</span>}<span className="text-[11px] text-muted">{timeAgo(n.createdAt)}</span></span>
                </button>
              </li>
            ))}
          </ul>
          <Link href="/notifications" onClick={() => setOpen(false)} className="block border-t border-line px-4 py-2.5 text-center text-sm font-medium text-brand hover:bg-surface2">See all</Link>
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const user = useUser();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", f);
    return () => document.removeEventListener("mousedown", f);
  }, []);
  const logout = async () => { await api.post("/api/auth/logout"); router.push("/login"); router.refresh(); };
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-label="Account menu" aria-expanded={open} className="flex items-center gap-2 rounded-full p-0.5 pr-2 hover:bg-surface2"><Avatar name={user.name} size={34} /></button>
      {open && (
        <div className="pop absolute right-0 z-40 mt-2 w-[min(16rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
          <div className="border-b border-line px-4 py-3">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
            <div className="mt-2 flex flex-wrap gap-1">{user.roles.map((r) => <Badge key={r} tone="brand">{ROLE_LABEL[r]}</Badge>)}</div>
          </div>
          <Link href="/profile" onClick={() => setOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-surface2"><UserIcon className="h-4 w-4" />My profile</Link>
          <Link href="/notifications?tab=preferences" onClick={() => setOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-surface2"><Settings className="h-4 w-4" />Notification settings</Link>
          <button onClick={logout} className="flex w-full items-center gap-2 border-t border-line px-4 py-2.5 text-sm text-bad hover:bg-surface2"><LogOut className="h-4 w-4" />Sign out</button>
        </div>
      )}
    </div>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [m, setM] = React.useState(false);
  React.useEffect(() => setM(true), []);
  return (
    <button onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} aria-label="Toggle dark mode" className="rounded-lg p-2 text-muted hover:bg-surface2 hover:text-ink">
      {m && resolvedTheme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </button>
  );
}

/** Signs the person out after 14 quiet days (the server enforces the same), with a warning one minute before. Long on purpose: people stay signed in. */
const IDLE_MS = 14 * 24 * 60 * 60_000;   // stays under the browser timer limit (about 24 days)
function IdleGuard() {
  const router = useRouter();
  React.useEffect(() => {
    let warn: ReturnType<typeof setTimeout>, out: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(warn); clearTimeout(out);
      warn = setTimeout(() => toast.warning("You will be signed out in 1 minute because of inactivity."), IDLE_MS - 60_000);
      out = setTimeout(async () => { await api.post("/api/auth/logout").catch(() => undefined); router.push("/login?expired=1"); }, IDLE_MS);
    };
    const ev = ["mousemove", "keydown", "click", "scroll", "touchstart"] as const;
    ev.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => { ev.forEach((e) => window.removeEventListener(e, reset)); clearTimeout(warn); clearTimeout(out); };
  }, [router]);
  return null;
}

export function Shell({ children, brandName = "Nexora", hidden = [] }: { children: React.ReactNode; brandName?: string; hidden?: string[] }) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobile, setMobile] = React.useState(false);
  const [palette, setPalette] = React.useState(false);
  React.useEffect(() => {
    try { setCollapsed(localStorage.getItem("nx_collapsed") === "1"); } catch { /* storage may be blocked */ }
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  React.useEffect(() => { if (!mobile) return; const p = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = p; }; }, [mobile]);
  const toggle = () => { setCollapsed(!collapsed); try { localStorage.setItem("nx_collapsed", collapsed ? "0" : "1"); } catch { /* ignore */ } };

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-brand focus:px-3 focus:py-2 focus:text-white">Skip to content</a>
      <IdleGuard />
      <RouteProgress />
      <aside className={cn("fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface transition-[width] duration-200 lg:flex", collapsed ? "w-[72px]" : "w-64")}>
        <div className={cn("flex h-16 items-center", collapsed ? "justify-center" : "px-4")}><Brand compact={collapsed} name={brandName} /></div>
        <Sidebar collapsed={collapsed} hidden={hidden} />
        <button onClick={toggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} className="m-3 flex items-center justify-center gap-2 rounded-lg border border-line py-2 text-xs text-muted hover:bg-surface2">
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" />Collapse</>}
        </button>
      </aside>

      {mobile && (
        <div className="fixed inset-0 z-50 lg:hidden" onMouseDown={(e) => e.target === e.currentTarget && setMobile(false)}>
          <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" />
          <aside className="slide-in-left relative flex h-full w-[min(18rem,85vw)] flex-col bg-surface pb-[env(safe-area-inset-bottom)] shadow-2xl">
            <div className="flex h-16 items-center justify-between px-4"><Brand name={brandName} /><button onClick={() => setMobile(false)} aria-label="Close menu" className="rounded-md p-1 text-muted"><X className="h-5 w-5" /></button></div>
            <Sidebar collapsed={false} onNavigate={() => setMobile(false)} hidden={hidden} />
          </aside>
        </div>
      )}

      <div className={cn("transition-[padding] duration-200", collapsed ? "lg:pl-[72px]" : "lg:pl-64")}>
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-surface/90 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-md sm:h-16 sm:gap-3 sm:px-6 lg:px-8">
          <button onClick={() => setMobile(true)} aria-label="Open menu" className="-ml-1 shrink-0 rounded-lg p-2.5 text-muted hover:bg-surface2 lg:hidden"><Menu className="h-5 w-5" /></button>
          <button onClick={() => setPalette(true)} className="flex h-10 min-w-0 flex-1 max-w-md items-center gap-2 rounded-lg border border-line bg-surface2/60 px-3 text-sm text-muted transition-colors hover:border-muted/50">
            <Search className="h-4 w-4" aria-hidden /><span className="flex-1 truncate text-left"><span className="sm:hidden">Search…</span><span className="hidden sm:inline">Search people, documents, tickets…</span></span>
            <kbd className="hidden rounded border border-line bg-surface px-1.5 py-0.5 text-[11px] sm:block">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex shrink-0 items-center sm:gap-1"><ThemeToggle /><Notifications /><ProfileMenu /></div>
        </header>
        <PagedMain>{children}</PagedMain>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}
