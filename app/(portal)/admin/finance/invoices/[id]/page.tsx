import { Suspense } from "react";
import { InvoiceDetail } from "@/features/finance/invoice-detail";

export const metadata = { title: "Invoice" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Suspense><InvoiceDetail id={id} /></Suspense>;
}
