"use client";
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { X, Inbox, Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import { cn, initials, avatarHue } from "@/lib/utils";
import { CountUp } from "@/components/ui/count-up";

/* ---------- Button ---------- */
const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-all duration-150 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98] whitespace-nowrap",
  {
    variants: {
      variant: {
        primary: "bg-brand text-white hover:bg-brand-strong shadow-sm dark:text-[#0b0e17]",
        secondary: "bg-surface text-ink border border-line hover:bg-surface2",
        ghost: "text-muted hover:bg-surface2 hover:text-ink",
        danger: "bg-bad text-white hover:opacity-90",
        soft: "bg-brand-soft text-brand hover:opacity-80",
      },
      size: { sm: "h-8 px-3", md: "h-10 px-4", lg: "h-11 px-5 text-[15px]", icon: "h-9 w-9" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);
export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button> & { loading?: boolean };
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, loading, children, disabled, ...p }, ref) => (
  <button ref={ref} className={cn(button({ variant, size }), className)} disabled={disabled || loading} {...p}>
    {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
    {children}
  </button>
));
Button.displayName = "Button";

/* ---------- Form controls ---------- */
const control = "w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70 transition-colors hover:border-muted/50 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25 disabled:opacity-60";
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(control, "h-10", className)} {...p} />);
Input.displayName = "Input";
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} className={cn(control, "min-h-[96px] py-2", className)} {...p} />);
Textarea.displayName = "Textarea";
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...p }, ref) => (
  <select ref={ref} className={cn(control, "h-10 pr-8", className)} {...p}>{children}</select>
));
Select.displayName = "Select";

export function Field({ label, error, hint, children, required }: { label: string; error?: string; hint?: string; children: React.ReactNode; required?: boolean }) {
  const id = React.useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">{label}{required && <span className="text-bad" aria-hidden> *</span>}</label>
      {React.isValidElement(children) ? React.cloneElement(children as React.ReactElement<Record<string, unknown>>, { id, "aria-invalid": !!error, "aria-describedby": error ? id + "-e" : undefined }) : children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && <p id={id + "-e"} role="alert" className="text-xs text-bad">{error}</p>}
    </div>
  );
}

/* ---------- Card, badge, avatar, skeleton, empty ---------- */
export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-2xl border border-line bg-surface shadow-card", className)} {...p}>{children}</div>;
}
export function CardHeader({ title, action, subtitle }: { title: React.ReactNode; action?: React.ReactNode; subtitle?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-5">
      <div><h3 className="text-[15px] font-semibold text-ink">{title}</h3>{subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}</div>
      {action}
    </div>
  );
}

const tones = {
  gray: "bg-surface2 text-muted", brand: "bg-brand-soft text-brand", green: "bg-emerald-500/10 text-ok", amber: "bg-amber-500/10 text-warn", red: "bg-red-500/10 text-bad", blue: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
};
export type Tone = keyof typeof tones;
export function Badge({ tone = "gray", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", tones[tone], className)}>{children}</span>;
}
export const statusTone = (s: string): Tone =>
  ({ APPROVED: "green", RESOLVED: "green", CLOSED: "gray", ACTIVE: "green", PENDING: "amber", OPEN: "blue", IN_PROGRESS: "brand", ON_HOLD: "amber", REJECTED: "red", CANCELLED: "gray", URGENT: "red", HIGH: "amber", MEDIUM: "blue", LOW: "gray", INACTIVE: "gray", ON_NOTICE: "amber" } as Record<string, Tone>)[s] ?? "gray";
export const label = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
export const StatusBadge = ({ status }: { status: string }) => <Badge tone={statusTone(status)}>{label(status)}</Badge>;

export function Avatar({ name, src, size = 36, className }: { name: string; src?: string; size?: number; className?: string }) {
  const h = avatarHue(name);
  if (src) return <img src={src} alt={name} width={size} height={size} className={cn("rounded-full object-cover", className)} style={{ width: size, height: size }} />;
  return (
    <span aria-label={name} className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, hsl(${h} 70% 52%), hsl(${(h + 40) % 360} 70% 42%))` }}>{initials(name)}</span>
  );
}
export const Skeleton = ({ className }: { className?: string }) => <div className={cn("skeleton h-4 w-full", className)} aria-hidden />;
export function EmptyState({ title, text, action, icon }: { title: string; text?: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="float-soft flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">{icon ?? <Inbox className="h-6 w-6" />}</div>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {text && <p className="max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <EmptyState title="Something went wrong" text={message} action={onRetry && <Button variant="secondary" onClick={onRetry}>Try again</Button>} />;
}

/* ---------- Modal and drawer ---------- */
function useEscape(onClose: () => void, open: boolean) {
  React.useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open, onClose]);
}
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  useEscape(onClose, open);
  if (!open) return null;
  return (
    <div className="fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cn("pop flex max-h-[90dvh] w-full flex-col rounded-t-2xl border border-line bg-surface shadow-2xl sm:rounded-2xl", wide ? "max-w-2xl" : "max-w-lg")}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5 sm:py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="shrink-0 rounded-md p-2 text-muted hover:bg-surface2"><X className="h-5 w-5" /></button>
        </div>
        <div className="scroll-smooth-y overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">{footer}</div>}
      </div>
    </div>
  );
}
export function Drawer({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  useEscape(onClose, open);
  if (!open) return null;
  return (
    <div className="fade-in fixed inset-0 z-50 bg-black/40 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={title} className="slide-in absolute right-0 top-0 flex h-full w-full max-w-xl flex-col border-l border-line bg-surface shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5 sm:py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="shrink-0 rounded-md p-2 text-muted hover:bg-surface2"><X className="h-5 w-5" /></button>
        </div>
        <div className="scroll-smooth-y flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">{footer}</div>}
      </aside>
    </div>
  );
}
export function Confirm({ open, onClose, onConfirm, title, text, danger, busy }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; text: string; danger?: boolean; busy?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant={danger ? "danger" : "primary"} loading={busy} onClick={onConfirm}>Confirm</Button></>}>
      <p className="text-sm text-muted">{text}</p>
    </Modal>
  );
}

/* ---------- Tabs ---------- */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cn("-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors", value === t.id ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink")}>
          {t.label}{t.count != null && <span className="ml-1.5 rounded-full bg-surface2 px-1.5 text-xs">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------- Pagination ---------- */
export function Pagination({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="flex items-center justify-between gap-3 px-1 pt-3 text-sm text-muted">
      <span>{total === 0 ? "No results" : `${(page - 1) * size + 1}–${Math.min(total, page * size)} of ${total}`}</span>
      <div className="flex items-center gap-1">
        <Button variant="secondary" size="icon" aria-label="Newer entries" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
        <span className="px-2">Page {page} / {pages}</span>
        <Button variant="secondary" size="icon" aria-label="Older entries" disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}

/* ---------- Page header, stat card ---------- */
export function PageHeader({ title, subtitle, actions, crumbs }: { title: string; subtitle?: string; actions?: React.ReactNode; crumbs?: { label: string; href?: string }[] }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        {crumbs && (
          <nav aria-label="Breadcrumb" className="mb-1 flex items-center gap-1.5 text-xs text-muted">
            {crumbs.map((c, i) => (<React.Fragment key={i}>{i > 0 && <span aria-hidden>/</span>}{c.href ? <a href={c.href} className="hover:text-ink">{c.label}</a> : <span>{c.label}</span>}</React.Fragment>))}
          </nav>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
export function Stat({ label, value, hint, icon, tone = "brand" }: { label: string; value: React.ReactNode; hint?: string; icon?: React.ReactNode; tone?: Tone }) {
  return (
    <Card className="card-lift p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">{label}</p>
        {icon && <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl", tones[tone])}>{icon}</span>}
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight"><CountUp value={value} /></p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </Card>
  );
}
