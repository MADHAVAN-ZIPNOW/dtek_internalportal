import { NotificationsView } from "@/features/notifications/notifications-view";

export const metadata = { title: "Notifications" };
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  return <NotificationsView initialTab={tab === "unread" || tab === "preferences" ? tab : "all"} />;
}
