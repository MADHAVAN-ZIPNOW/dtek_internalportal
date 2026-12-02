import { Suspense } from "react";
import { HelpdeskPage } from "@/features/it/helpdesk-page";

export const metadata = { title: "IT helpdesk" };
export default function Page() {
  return <Suspense><HelpdeskPage /></Suspense>;
}
