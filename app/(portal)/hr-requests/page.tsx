import { Suspense } from "react";
import { HrRequestsPage } from "@/features/hr-requests/hr-requests-page";

export const metadata = { title: "HR requests" };
export default function Page() {
  return <Suspense><HrRequestsPage /></Suspense>;
}
