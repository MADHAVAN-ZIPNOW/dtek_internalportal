import { route } from "@/lib/api";
import { can } from "@/lib/rbac";
import { activeLabel, labels, configured } from "@/server/services/assistant/accounts";
import { usage } from "@/server/services/assistant/store";

/** Never returns a token: only the account NAMES, which one is active, and this person's usage. Admins also get the list to choose from. */
export const GET = route({ need: "portal.use" }, async ({ user }) => {
  const isAdmin = can(user.roles, "settings.manage");
  return { ready: configured(), isAdmin, active: isAdmin ? await activeLabel() : null, accounts: isAdmin ? labels() : [], ...usage(user.uid) };
});
