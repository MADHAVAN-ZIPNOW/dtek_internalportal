"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Badge, Card, EmptyState, ErrorState, Skeleton, label } from "@/components/ui";
import { api } from "@/lib/client";
import { errMsg } from "@/features/hr-requests/work-item";
import { CatalogIcon, type CatalogItem } from "./shared";

export function ServiceCatalog({ onPick }: { onPick: (item: CatalogItem) => void }) {
  const q = useQuery({ queryKey: ["/api/it/catalog"], queryFn: () => api.get<{ items: CatalogItem[] }>("/api/it/catalog").then((r) => r.items) });
  if (q.isLoading) return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>;
  if (q.isError) return <Card><ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /></Card>;
  if (!q.data?.length) return <Card><EmptyState title="The catalog is empty" text="IT has not published any services yet. You can still raise a ticket." /></Card>;
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {q.data.map((i) => (
        <li key={i.id}>
          <button onClick={() => onPick(i)} className="group flex h-full w-full flex-col rounded-2xl border border-line bg-surface p-5 text-left shadow-card transition-all hover:-translate-y-0.5 hover:border-brand/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand"><CatalogIcon name={i.icon} className="h-5 w-5" /></span>
            <h3 className="mt-3 font-semibold text-ink">{i.name}</h3>
            <p className="mt-1 flex-1 text-sm text-muted">{i.description}</p>
            <div className="mt-4 flex items-center justify-between"><Badge tone="gray">{label(i.category)}</Badge><span className="flex items-center gap-1 text-sm font-medium text-brand">{i.assetType ? "Request" : "Raise"}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></span></div>
          </button>
        </li>
      ))}
    </ul>
  );
}
