"use client";
import { PageHeader } from "@/components/ui";
import { StaffQueue } from "./work-tables";
import { HR_CATEGORIES } from "./hr-requests-page";

export function AdminHrPage() {
  return (
    <div>
      <PageHeader title="HR request queue" subtitle="Triage, assign and resolve employee requests. Items past their SLA target are flagged in red." crumbs={[{ label: "Administration", href: "/admin" }, { label: "HR requests" }]} />
      <StaffQueue listUrl="/api/admin/hr" categories={HR_CATEGORIES} noun="request" exportName="hr-requests" />
    </div>
  );
}
