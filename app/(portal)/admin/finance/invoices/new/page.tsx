import { Suspense } from "react";
import { InvoiceEditor } from "@/features/finance/invoice-editor";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "New invoice" };
export default function Page() {
  return (
    <div>
      <PageHeader title="New invoice" subtitle="Describe it in plain words, check the draft, then save." crumbs={[{ label: "Administration", href: "/admin" }, { label: "Finance", href: "/admin/finance?tab=invoices" }, { label: "New invoice" }]} />
      <Suspense><InvoiceEditor /></Suspense>
    </div>
  );
}
