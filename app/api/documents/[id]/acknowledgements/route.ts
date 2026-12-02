import { audit, route } from "@/lib/api";
import { ackTracking } from "@/server/services/documents";
import { toCsv } from "@/lib/utils";

export const GET = route<unknown, { id: string }>({ need: "content.manage" }, async ({ user, params, query }) => {
  const t = await ackTracking(params.id);
  if (query.get("format") === "csv") {
    await audit(user, "document.ack.export", "Document", params.id, t.document.title);
    const csv = toCsv(t.rows.map((r) => ({ Name: r.name, Email: r.email, "Employee ID": r.code, Department: r.department, Status: r.acknowledgedAt ? "Acknowledged" : "Pending", "Acknowledged at": r.acknowledgedAt ? r.acknowledgedAt.toISOString() : "" })));
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="acknowledgements-v${t.document.version}.csv"` } });
  }
  return t;
});
