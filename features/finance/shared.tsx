"use client";
/** Small helpers shared by every Finance screen. */
import * as React from "react";
import { Download } from "lucide-react";
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton, type Tone } from "@/components/ui";
import { useUser } from "@/components/providers";
import { can } from "@/lib/rbac";
import { inr, formatMoney } from "@/lib/finance/money";
import { qs } from "@/lib/client";

export const FIN = "/api/admin/finance";

/** What the signed-in person may do in Finance. The server enforces the same rules again on every call. */
export function useFinanceRights() {
  const u = useUser();
  return { uid: u.uid, manage: can(u.roles, "finance.manage"), approve: can(u.roles, "finance.approve"), isSuper: u.roles.includes("SUPER_ADMIN") };
}

export const rupee = (n: number | string | null | undefined) => inr(n ?? 0);
export const money = (n: number | string | null | undefined, currency = "INR") => formatMoney(n ?? 0, currency);
/** Compact for charts and tiles: 1.2L, 3.4Cr. */
export function compact(n: number) {
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(a >= 1e8 ? 0 : 1)}Cr`;
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(a >= 1e6 ? 0 : 1)}L`;
  if (a >= 1e3) return `${s}₹${(a / 1e3).toFixed(0)}k`;
  return `${s}₹${Math.round(a)}`;
}

const TONES: Record<string, Tone> = {
  DRAFT: "gray", SENT: "blue", VIEWED: "brand", PARTIALLY_PAID: "amber", PAID: "green", OVERDUE: "red", CANCELLED: "gray", VOID: "gray",
  PENDING_APPROVAL: "amber", APPROVED: "green", REJECTED: "red", SUBMITTED: "amber", POSTED: "green",
};
export const finTone = (s: string): Tone => TONES[s] ?? "gray";
export const StatusPill = ({ status }: { status: string }) => <Badge tone={finTone(status)}>{status.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</Badge>;

/** CSV / Excel / PDF download links for a report served by /api/admin/finance/export. */
export function ExportButtons({ report, params, formats = ["csv", "xlsx", "pdf"] }: { report: string; params?: Record<string, string | number | undefined>; formats?: ("csv" | "xlsx" | "pdf")[] }) {
  return (
    <div className="flex gap-1.5">
      {formats.map((f) => (
        <a key={f} href={`${FIN}/export${qs({ report, format: f, ...params })}`} download>
          <Button variant="secondary" size="sm" type="button"><Download className="h-3.5 w-3.5" aria-hidden />{f === "xlsx" ? "Excel" : f.toUpperCase()}</Button>
        </a>
      ))}
    </div>
  );
}

/** Loading placeholder for a tab. */
export const TabLoading = ({ cards = 4 }: { cards?: number }) => (
  <div className="space-y-4" aria-busy="true" aria-label="Loading">
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: cards }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
    <Skeleton className="h-64 rounded-2xl" />
  </div>
);
export const TabError = ({ message, onRetry }: { message: string; onRetry?: () => void }) => <Card><ErrorState message={message} onRetry={onRetry} /></Card>;
export const TabEmpty = ({ title, text, action }: { title: string; text?: string; action?: React.ReactNode }) => <Card><EmptyState title={title} text={text} action={action} /></Card>;

export const errText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
export const today = () => new Date().toISOString().slice(0, 10);
export const isoDay = (d?: string | Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");
