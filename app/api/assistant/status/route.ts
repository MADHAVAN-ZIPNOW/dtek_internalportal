import { route } from "@/lib/api";
import { can } from "@/lib/rbac";
import { activeLabel, labels, configured } from "@/server/services/assistant/accounts";
import { usage } from "@/server/services/assistant/store";
import { gatewayConfigured } from "@/server/services/claude-gateway";

/** Never returns a token: only the account NAMES, which one is active, and this person's usage. Admins also get the list to choose from. */
export const GET = route({ need: "portal.use" }, async ({ user }) => {
  const isAdmin = can(user.roles, "settings.manage");
  const viaTeamPulse = gatewayConfigured();   // accounts, switching and usage are managed in Team-Pulse then
  return { ready: viaTeamPulse || configured(), isAdmin, managedIn: viaTeamPulse ? "Team-Pulse" : null, active: isAdmin && !viaTeamPulse ? await activeLabel() : null, accounts: isAdmin && !viaTeamPulse ? labels() : [], ...usage(user.uid) };
});
