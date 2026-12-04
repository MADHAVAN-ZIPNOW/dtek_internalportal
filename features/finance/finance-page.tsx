"use client";
import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PageHeader, Tabs } from "@/components/ui";
import { FinanceDashboard } from "./dashboard";
import { Invoices } from "./invoices";
import { Parties } from "./parties";
import { Expenses } from "./expenses";
import { Bills } from "./bills";
import { PayrollCost } from "./payroll-cost";
import { Budgets } from "./budgets";
import { GstTax } from "./gst";
import { BankCash } from "./bank";
import { Reports } from "./reports";
import { AuditTrail } from "./audit-trail";
import { FinanceSettings } from "./settings";

const TABS = [
  { id: "dashboard", label: "Dashboard" }, { id: "invoices", label: "Invoices" }, { id: "parties", label: "Customers & vendors" }, { id: "expenses", label: "Expenses" },
  { id: "bills", label: "Bills" }, { id: "payroll", label: "Payroll cost" }, { id: "budgets", label: "Budgets" }, { id: "gst", label: "GST & tax" },
  { id: "bank", label: "Bank & cash" }, { id: "reports", label: "Reports" }, { id: "audit", label: "Audit trail" }, { id: "settings", label: "Settings" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** The Finance workspace. Only Finance Admin and Super Admin reach this page (proxy.ts) and every API behind it checks the same permission again. */
export function FinancePage() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const t = sp.get("tab");
  const [tab, setTabState] = React.useState<Tab>(TABS.some((x) => x.id === t) ? (t as Tab) : "dashboard");
  const setTab = (v: Tab) => { setTabState(v); router.replace(`${path}?tab=${v}`, { scroll: false }); };
  return (
    <div>
      <PageHeader title="Finance" subtitle="Invoices, bills, expenses, GST, budgets, bank and reports, with every change on the audit trail." crumbs={[{ label: "Administration", href: "/admin" }, { label: "Finance" }]} />
      <Tabs tabs={[...TABS]} value={tab} onChange={setTab} />
      <div className="pt-6" role="tabpanel">
        {tab === "dashboard" && <FinanceDashboard onOpen={(x) => setTab(x as Tab)} />}
        {tab === "invoices" && <Invoices />}
        {tab === "parties" && <Parties />}
        {tab === "expenses" && <Expenses />}
        {tab === "bills" && <Bills />}
        {tab === "payroll" && <PayrollCost />}
        {tab === "budgets" && <Budgets />}
        {tab === "gst" && <GstTax />}
        {tab === "bank" && <BankCash />}
        {tab === "reports" && <Reports />}
        {tab === "audit" && <AuditTrail />}
        {tab === "settings" && <FinanceSettings />}
      </div>
    </div>
  );
}
