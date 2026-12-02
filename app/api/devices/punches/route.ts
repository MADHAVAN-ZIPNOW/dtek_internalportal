import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { deviceByKey, ingestPunches } from "@/server/services/devices";

const schema = z.object({
  punches: z.array(z.object({
    employeeCode: z.string().trim().min(1).max(40),
    timestamp: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Use an ISO date and time, for example 2026-12-01T09:12:00+05:30"),
    direction: z.enum(["in", "out", "auto"]).optional(),
  })).min(1).max(500),
});

/**
 * Machines (or the bridge program) send punches here: POST /api/devices/punches with header `X-Device-Key: nxd_...`
 * body: { "punches": [ { "employeeCode": "NX1001", "timestamp": "2026-12-01T09:12:00+05:30", "direction": "in" } ] }
 */
export async function POST(req: NextRequest) {
  const device = await deviceByKey(req.headers.get("x-device-key"));
  if (!device) return NextResponse.json({ error: "Unknown or inactive device key." }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid body." }, { status: 400 });
  const out = await ingestPunches(device.id, parsed.data.punches.map((p) => ({ employeeCode: p.employeeCode, at: new Date(p.timestamp), direction: p.direction })));
  return NextResponse.json(out);
}
