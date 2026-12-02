import { NextResponse, type NextRequest } from "next/server";
import { deviceBySerial, ingestPunches, parseAttlog } from "@/server/services/devices";
import { db } from "@/lib/db";

const text = (s: string) => new NextResponse(s, { headers: { "Content-Type": "text/plain" } });

/** ZKTeco / eSSL / Biomax "ADMS" push. Set the machine's cloud server to this site's address and port 443 (or 80), and register its serial number in Admin → Attendance devices. */
export async function GET(req: NextRequest) {
  const sn = req.nextUrl.searchParams.get("SN") ?? "";
  const d = await deviceBySerial(sn);
  if (!d) return new NextResponse("Unknown device", { status: 403 });
  await db.attendanceDevice.update({ where: { id: d.id }, data: { lastSeenAt: new Date() } });
  return text(`GET OPTION FROM: ${sn}\nStamp=9999\nOpStamp=9999\nErrorDelay=60\nDelay=30\nTransTimes=00:00;14:00\nTransInterval=1\nTransFlag=TransData AttLog\nRealtime=1\nEncrypt=0\n`);
}

export async function POST(req: NextRequest) {
  const sn = req.nextUrl.searchParams.get("SN") ?? "";
  const d = await deviceBySerial(sn);
  if (!d) return new NextResponse("Unknown device", { status: 403 });
  if ((req.nextUrl.searchParams.get("table") ?? "").toUpperCase() !== "ATTLOG") return text("OK");
  const rows = parseAttlog(await req.text());
  if (rows.length) await ingestPunches(d.id, rows);
  return text(`OK: ${rows.length}`);
}
