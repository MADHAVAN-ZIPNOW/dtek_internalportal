/** Company profile and finance controls (approval limit, period close). Every change is audited with before and after. */
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, forbidden } from "@/lib/api";
import { can } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";
import { isValidGstin, isValidIfsc, isValidPan, normGstin, normPan } from "@/lib/finance/india";
import { TEMPLATES } from "@/lib/finance/invoice-schema";
import { cleanText, dateInput, finAudit, getCompany, moneyInput, plain, snap } from "./core";

const file = z.string().trim().max(500).refine((v) => v === "" || /^\/api\/files\/[0-9a-f-]{36}\/[^"'<>\s]+$/.test(v), "Upload the image with the Upload button");

export const companySchema = z.object({
  legalName: z.string().trim().min(2, "Enter the company name").max(160),
  tradeName: cleanText(160), logoUrl: file.default(""), signatureUrl: file.default(""),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour"),
  addressLine1: cleanText(200), addressLine2: cleanText(200), city: cleanText(80), stateCode: z.string().regex(/^(\d{2})?$/, "Choose a state").default(""), pincode: cleanText(10),
  gstin: cleanText(15), pan: cleanText(10), email: cleanText(120), phone: cleanText(30), website: cleanText(120),
  bankName: cleanText(120), bankAccountName: cleanText(120), bankAccountNo: cleanText(40), bankIfsc: cleanText(20), bankBranch: cleanText(120), upiId: cleanText(80),
  defaultTerms: cleanText(4000), defaultNotes: cleanText(2000), signatory: cleanText(120),
  defaultTemplate: z.enum(TEMPLATES), paymentTermsDays: z.number().int().min(0).max(365), invoicePrefix: z.string().trim().regex(/^[A-Za-z0-9]{1,10}$/, "Letters and digits only, up to 10"),
  approvalLimit: moneyInput,
  /** yyyy-mm-dd or empty to reopen. Only a Super Admin may change it. */
  lockedUntil: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(""),
  einvoiceEnabled: z.boolean().default(false),
});
export type CompanyInput = z.infer<typeof companySchema>;

export async function loadCompany() {
  const c = await getCompany();
  return plain({ ...c, lockedUntil: c.lockedUntil ? c.lockedUntil.toISOString().slice(0, 10) : "" });
}

export async function saveCompany(user: SessionUser, input: CompanyInput) {
  const errs: Record<string, string> = {};
  const gstin = normGstin(input.gstin), pan = normPan(input.pan);
  if (gstin && !isValidGstin(gstin)) errs.gstin = "This GSTIN is not valid (check the 15 characters).";
  if (pan && !isValidPan(pan)) errs.pan = "This PAN is not valid.";
  if (input.bankIfsc && !isValidIfsc(input.bankIfsc)) errs.bankIfsc = "IFSC should look like HDFC0001234.";
  if (input.upiId && !/^[\w.\-]{2,}@[A-Za-z]{2,}$/.test(input.upiId)) errs.upiId = "UPI id should look like name@bank.";
  if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) errs.email = "Enter a valid e-mail address.";
  if (gstin && input.stateCode && gstin.slice(0, 2) !== input.stateCode) errs.stateCode = "The state does not match the first two digits of the GSTIN.";
  if (Object.keys(errs).length) throw badRequest("Please fix the highlighted fields.", errs);

  const before = await getCompany();
  const newLock = input.lockedUntil ? new Date(`${input.lockedUntil}T23:59:59`) : null;
  const lockChanged = (before.lockedUntil?.getTime() ?? null) !== (newLock?.getTime() ?? null);
  if (lockChanged && !user.roles.includes("SUPER_ADMIN")) throw forbidden("Only a Super Admin can close or reopen a period.");
  const limitChanged = !before.approvalLimit.equals(input.approvalLimit);
  if (limitChanged && !can(user.roles, "finance.approve")) throw forbidden("You need approval rights to change the approval limit.");

  await db.$transaction(async (tx) => {
    const after = await tx.companyProfile.update({ where: { id: "company" }, data: { ...input, gstin, pan, bankIfsc: input.bankIfsc.toUpperCase(), approvalLimit: input.approvalLimit.toFixed(2), lockedUntil: newLock } });
    await finAudit(tx, user, lockChanged ? "period.lock" : "company.update", "CompanyProfile", "company", lockChanged ? (newLock ? `Period closed up to ${input.lockedUntil}` : "Period reopened") : "Company profile updated", { before: snap(before), after: snap(after) });
  });
  return loadCompany();
}
