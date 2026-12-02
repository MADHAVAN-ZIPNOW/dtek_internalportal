import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { UserProvider } from "@/components/providers";
import { Shell } from "@/components/layout/shell";

/** Every signed-in page lives under here: the session is checked on the server, then the app shell (sidebar, top bar, search, notifications) is drawn around the page. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await getSession();
  if (!user) redirect("/login");
  return <UserProvider user={user}><Shell>{children}</Shell></UserProvider>;
}
