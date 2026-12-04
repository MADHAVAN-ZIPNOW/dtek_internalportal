/* Deletes ALL rows from every table (a clean slate). Only runs with WIPE_CONFIRM=yes. Then run `npm run db:seed` (bootstrap) to add roles, settings and the first admin. */
import { PrismaClient } from "@prisma/client";

if (process.env.WIPE_CONFIRM !== "yes") { console.error("Refusing to wipe: set WIPE_CONFIRM=yes"); process.exit(1); }
const db = new PrismaClient();
const order = ["payment", "bankEntry", "taxLedgerEntry", "invoiceItem", "invoice", "bill", "expense", "budget", "bankAccount", "customer", "vendor", "numberSeries", "companyProfile", "punch", "attendanceDevice", "auditLog", "notification", "learningProgress", "eventRegistration", "documentAcknowledgement", "documentVersion", "ticketComment", "assetAssignment", "leaveApproval", "regularizationRequest", "attendance", "payslip", "reimbursement", "userSkill", "leaveBalance", "leaveRequest", "hRRequest", "iTTicket", "announcement", "event", "document", "documentCategory", "asset", "knowledgeArticle", "faq", "jobOpening", "learningResource", "benefit", "holiday", "leaveType", "employeeProfile", "userRole", "rolePermission", "user", "role", "permission", "department", "designation", "location", "systemSetting"] as const;
(async () => {
  for (const t of order) { const r = await (db as unknown as Record<string, { deleteMany: () => Promise<{ count: number }> }>)[t]!.deleteMany(); if (r.count) console.log(t, r.count); }
  console.log("Wiped.");
  await db.$disconnect();
})().catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
