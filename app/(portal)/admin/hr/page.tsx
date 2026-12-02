import { Suspense } from "react";
import { AdminHrPage } from "@/features/hr-requests/admin-hr-page";

export const metadata = { title: "HR request queue" };
export default function Page() {
  return <Suspense><AdminHrPage /></Suspense>;
}
