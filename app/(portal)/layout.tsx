import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { db } from "@/lib/db";
import { UserProvider } from "@/components/providers";
import { Shell } from "@/components/layout/shell";
import { Assistant } from "@/features/assistant/assistant-panel";
import { AppUpdatePrompt } from "@/components/layout/app-update";

/** Every signed-in page lives under here: the session is checked on the server, then the app shell (sidebar, top bar, search, notifications) is drawn around the page.
 *  Branding (company name, accent colour) and the feature flags set in Admin → System settings are applied here. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await getSession();
  if (!user) redirect("/login");
  const rows = await db.systemSetting.findMany({ where: { OR: [{ key: { startsWith: "brand." } }, { key: { startsWith: "feature." } }] } });
  const get = (k: string) => rows.find((r) => r.key === k)?.value;
  const accent = /^#[0-9a-fA-F]{6}$/.test(get("brand.accent") ?? "") ? get("brand.accent")! : "";
  const off = (flag: string, href: string) => (get(`feature.${flag}`) === "off" ? [href] : []);
  const hidden = [...off("learning", "/learning"), ...off("careers", "/learning"), ...off("events", "/events"), ...off("attendance", "/attendance")];
  return (
    <UserProvider user={user}>
      <div style={accent ? ({ "--brand": accent, "--brand-strong": accent } as React.CSSProperties) : undefined}>
        <Shell brandName={get("brand.name") || "Nexora"} hidden={hidden}>{children}</Shell>
        <Assistant />
        <AppUpdatePrompt />
      </div>
    </UserProvider>
  );
}
