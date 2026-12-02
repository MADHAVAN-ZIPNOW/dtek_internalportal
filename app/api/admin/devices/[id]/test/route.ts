import { z } from "zod";
import { notFound, route } from "@/lib/api";
import { db } from "@/lib/db";
import { ingestPunches } from "@/server/services/devices";

/** Sends one test punch as if the machine had reported it, so the whole chain (machine code, employee, attendance) can be checked without touching the machine. */
export const POST = route<{ employeeCode: string }, { id: string }>({ need: "hr.manage", body: z.object({ employeeCode: z.string().trim().min(1, "Enter an employee code, for example NX1001.") }) }, async ({ params, body }) => {
  const d = await db.attendanceDevice.findUnique({ where: { id: params.id } });
  if (!d) throw notFound("No such machine.");
  return ingestPunches(d.id, [{ employeeCode: body.employeeCode, at: new Date(), direction: "auto" }]);
});
