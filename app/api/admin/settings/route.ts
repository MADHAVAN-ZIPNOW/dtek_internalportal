import { route } from "@/lib/api";
import { getSettings, saveSettings, settingsInput } from "@/server/services/admin";

export const GET = route({ need: "settings.manage" }, async () => getSettings());
export const PUT = route({ need: "settings.manage", body: settingsInput }, async ({ user, body }) => saveSettings(user, body));
