import { Suspense } from "react";
import { AdminItPage } from "@/features/it/admin-it-page";

export const metadata = { title: "IT service desk" };
export default function Page() {
  return <Suspense><AdminItPage /></Suspense>;
}
