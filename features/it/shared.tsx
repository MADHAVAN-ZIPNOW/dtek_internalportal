"use client";
import * as React from "react";
import { AppWindow, Cloud, FolderOpen, Headphones, Keyboard, KeyRound, Laptop, LifeBuoy, Lock, Mail, Monitor, Mouse, Printer, ShieldCheck, Smartphone, Wifi, Wrench, type LucideIcon } from "lucide-react";

export const IT_CATEGORIES = ["LAPTOP", "SOFTWARE", "NETWORK", "ACCESS", "HARDWARE", "OTHER"];

export const CATALOG_ICONS: Record<string, LucideIcon> = { Laptop, AppWindow, ShieldCheck, FolderOpen, Monitor, Wifi, Smartphone, KeyRound, Printer, Headphones, Keyboard, Mouse, Cloud, Lock, Mail, Wrench, LifeBuoy };
export const CatalogIcon = ({ name, className }: { name: string; className?: string }) => {
  const I = CATALOG_ICONS[name] ?? LifeBuoy;
  return <I className={className} aria-hidden />;
};

export type CatalogItem = { id: string; name: string; description: string; icon: string; category: string; priority: string; assetType?: string; template: string; enabled: boolean };
export type KbItem = { id: string; title: string; category: string; views: number; helpful: number; updatedAt: string; snippet: string };
export type AssetRow = { id: string; tag: string; name: string; type: string; serial: string; status: string; purchasedOn: string; warrantyEnds: string; holder: { id: string; name: string } | null; returnPending: boolean };

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
