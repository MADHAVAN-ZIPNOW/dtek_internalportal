import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { DevicesAdmin } from "@/features/devices/devices-admin";

export const metadata: Metadata = { title: "Attendance devices" };

export default function DevicesPage() {
  return (
    <>
      <PageHeader title="Attendance devices" subtitle="Connect fingerprint, face, card or QR machines. Their punches become each person's daily check-in and check-out." crumbs={[{ label: "Admin", href: "/admin" }, { label: "Attendance devices" }]} />
      <DevicesAdmin />
    </>
  );
}
