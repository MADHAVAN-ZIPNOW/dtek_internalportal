import { route, badRequest, forbidden } from "@/lib/api";
import { can } from "@/lib/rbac";
import { audit } from "@/lib/api";
import { EXPORT_NEEDS, exportCsv, type ExportEntity } from "@/server/services/admin";

export const GET = route({}, async ({ user, query }) => {
  const entity = query.get("entity") as ExportEntity | null;
  if (!entity || !(entity in EXPORT_NEEDS)) throw badRequest("Choose what to export: employees, leave, tickets, requests or audit.");
  if (!can(user.roles, EXPORT_NEEDS[entity])) throw forbidden();
  const csv = await exportCsv(entity, query);
  await audit(user, "data.export", "Export", entity, `Exported ${entity}`);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="nexora-${entity}-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
});
