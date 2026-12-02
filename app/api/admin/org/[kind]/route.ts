import { route } from "@/lib/api";
import { orgSave, orgSchema, type OrgKind } from "@/server/services/admin";

export const POST = route<unknown, { kind: string }>({ need: "employees.manage" }, async ({ user, req, params }) => {
  const data = orgSchema(params.kind).parse(await req.json().catch(() => ({})));
  return orgSave(user, params.kind as OrgKind, null, data);
});
