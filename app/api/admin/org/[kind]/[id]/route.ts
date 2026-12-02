import { route } from "@/lib/api";
import { orgDelete, orgSave, orgSchema, type OrgKind } from "@/server/services/admin";

type P = { kind: string; id: string };
export const PUT = route<unknown, P>({ need: "employees.manage" }, async ({ user, req, params }) => {
  const data = orgSchema(params.kind).parse(await req.json().catch(() => ({})));
  return orgSave(user, params.kind as OrgKind, params.id, data);
});
export const DELETE = route<unknown, P>({ need: "employees.manage" }, async ({ user, params }) => {
  orgSchema(params.kind);
  return orgDelete(user, params.kind as OrgKind, params.id);
});
