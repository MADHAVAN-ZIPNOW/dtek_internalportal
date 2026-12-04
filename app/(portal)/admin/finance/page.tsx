import { Suspense } from "react";
import { FinancePage } from "@/features/finance/finance-page";

export const metadata = { title: "Finance" };
export default function Page() {
  return <Suspense><FinancePage /></Suspense>;
}
