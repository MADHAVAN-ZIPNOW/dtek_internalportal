import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { CompanyAttendance } from "@/features/attendance/company-attendance";

export const metadata: Metadata = { title: "Company attendance" };

export default function Page() {
  return (
    <>
      <PageHeader title="Company attendance" subtitle="Everyone's status today and each person's month, in one place." crumbs={[{ label: "Admin", href: "/admin" }, { label: "Company attendance" }]} />
      <CompanyAttendance />
    </>
  );
}
