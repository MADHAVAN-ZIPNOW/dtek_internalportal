"use client";
import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button, Card, PageHeader, Tabs } from "@/components/ui";
import { MyWorkTable } from "@/features/hr-requests/work-tables";
import { RaiseForm, type RaiseValues } from "@/features/hr-requests/work-item";
import { IT_CATEGORIES, type CatalogItem } from "./shared";
import { KnowledgeBrowser, SubjectSuggestions } from "./knowledge-base";
import { AssetRequestModal, MyAssets } from "./my-assets";
import { ServiceCatalog } from "./service-catalog";

const TABS = [{ id: "tickets", label: "My tickets" }, { id: "raise", label: "Raise a ticket" }, { id: "kb", label: "Knowledge base" }, { id: "assets", label: "Assets" }, { id: "catalog", label: "Service catalog" }] as const;
type Tab = (typeof TABS)[number]["id"];
const LIST = "/api/it/tickets";

export function HelpdeskPage() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const qc = useQueryClient();
  const initial = sp.get("tab");
  const [tab, setTabState] = React.useState<Tab>(TABS.some((t) => t.id === initial) ? (initial as Tab) : "tickets");
  const [prefill, setPrefill] = React.useState<Partial<RaiseValues> & { n: number }>({ n: 0, subject: sp.get("subject") ?? undefined });
  const [suggest, setSuggest] = React.useState("");
  const [assetType, setAssetType] = React.useState<string | null>(null);

  const setTab = (t: Tab) => { setTabState(t); router.replace(`${path}?tab=${t}`, { scroll: false }); };
  const pick = (i: CatalogItem) => {
    if (i.assetType) { setAssetType(i.assetType); return; }
    setPrefill({ n: prefill.n + 1, category: i.category, priority: i.priority, subject: i.name, description: i.template });
    setTab("raise");
  };

  return (
    <div>
      <PageHeader title="IT helpdesk" subtitle="Get help, find answers, manage your devices and request IT services."
        actions={tab !== "raise" && <Button onClick={() => { setPrefill({ n: prefill.n + 1 }); setTab("raise"); }}><Plus className="h-4 w-4" aria-hidden />Raise a ticket</Button>} />
      <Tabs tabs={[...TABS]} value={tab} onChange={setTab} />
      <div className="pt-6" role="tabpanel">
        {tab === "tickets" && <MyWorkTable listUrl={LIST} categories={IT_CATEGORIES} noun="ticket" emptyAction={<Button onClick={() => setTab("raise")}>Raise a ticket</Button>} />}
        {tab === "raise" && (
          <Card className="mx-auto max-w-2xl p-6">
            <h2 className="mb-1 text-lg font-semibold">Raise a ticket</h2>
            <p className="mb-5 text-sm text-muted">Describe the problem. We will suggest articles that may fix it straight away.</p>
            <RaiseForm key={prefill.n} endpoint={LIST} categories={IT_CATEGORIES} initial={prefill} submitLabel="Submit ticket" onSubjectChange={setSuggest}
              belowSubject={<SubjectSuggestions subject={suggest} />}
              onDone={() => { qc.invalidateQueries({ queryKey: [LIST] }); setTab("tickets"); }} />
          </Card>
        )}
        {tab === "kb" && <KnowledgeBrowser onRaise={() => setTab("raise")} />}
        {tab === "assets" && <MyAssets />}
        {tab === "catalog" && <ServiceCatalog onPick={pick} />}
      </div>
      <AssetRequestModal open={!!assetType} initialType={assetType ?? undefined} onClose={() => setAssetType(null)} onDone={() => setTab("assets")} />
    </div>
  );
}
