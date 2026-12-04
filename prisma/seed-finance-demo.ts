/* Finance DEMO data: 20 customers, 8 vendors, 30 invoices in every status, 6 months of expenses and bills, budgets, bank lines, payments.
   It runs the real services (so numbering, GST ledger and audit trail are exactly what the app produces) and needs an existing Super Admin.
   NEVER run it on a live database. Run:  CONFIRM_DEMO=yes npm run db:seed:finance
   The GSTINs below are made up (valid shape and checksum, but not real taxpayers). */
import { addDays, format, subDays, subMonths } from "date-fns";
import { db } from "../lib/db";
import type { SessionUser } from "../lib/session";
import { gstinCheckChar } from "../lib/finance/india";
import { D } from "../lib/finance/money";
import { customerSchema, vendorSchema, createCustomer, createVendor } from "../server/services/finance/parties";
import { defaultDoc, saveInvoice, cancelInvoice } from "../server/services/finance/invoices";
import { recordInvoicePayment, invoicePaymentSchema } from "../server/services/finance/invoice-payments";
import { createExpense, decideExpense, expenseSchema } from "../server/services/finance/expenses";
import { createBill, approveBill, billSchema } from "../server/services/finance/bills";
import { payBill, payClaim, paymentSchema } from "../server/services/finance/payments";
import { createBudget, budgetSchema } from "../server/services/finance/budgets";
import { createAccount, accountSchema, createEntry, entrySchema } from "../server/services/finance/bank";
import { emptyItem } from "../lib/finance/invoice-schema";
import { getCompany } from "../server/services/finance/core";

let seed = 20261204;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const ymd = (d: Date) => format(d, "yyyy-MM-dd");
const today = new Date();
const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const fakePan = () => Array.from({ length: 5 }, () => pick([...letters])).join("") + String(int(1000, 9999)) + pick([...letters]);
function fakeGstin(state: string) {
  const first14 = `${state}${fakePan()}${int(1, 9)}Z`;
  return first14 + gstinCheckChar(first14);
}

const CUSTOMERS: [string, string, string][] = [   // name, city, state code
  ["Acme Retail Pvt Ltd", "Bengaluru", "29"], ["Bluepeak Logistics Ltd", "Chennai", "33"], ["Cedar Health Services", "Hyderabad", "36"], ["Dunmore Foods Pvt Ltd", "Mumbai", "27"],
  ["Eastbay Textiles", "Surat", "24"], ["Finlay Capital Advisors", "Gurugram", "06"], ["Greenfield Agritech", "Coimbatore", "33"], ["Harbor Marine Works", "Kochi", "32"],
  ["Indus Learning Labs", "Pune", "27"], ["Jasper Auto Components", "Chennai", "33"], ["Kestrel Media Pvt Ltd", "New Delhi", "07"], ["Lumen Solar Energy", "Jaipur", "08"],
  ["Meridian Hotels & Resorts", "Goa", "30"], ["Northwind Pharma Ltd", "Ahmedabad", "24"], ["Orbit Telecom Services", "Bengaluru", "29"], ["Pinnacle Realty Group", "Mumbai", "27"],
  ["Quartz Education Trust", "Madurai", "33"], ["Riverside Hospitals", "Hyderabad", "36"], ["Summit Insurance Brokers", "Kolkata", "19"], ["Tidal Software Solutions", "Chennai", "33"],
];
const VENDORS: [string, string, string, string, number][] = [   // name, city, state, TDS section, rate
  ["Skyline Office Spaces", "Chennai", "33", "194I", 10], ["CloudNest Hosting", "Bengaluru", "29", "194C", 2], ["Prime Print & Pack", "Chennai", "33", "194C", 1], ["Vertex Legal Associates", "Chennai", "33", "194J", 10],
  ["Zenith Travel Desk", "Mumbai", "27", "", 0], ["BrightSpark Electricals", "Chennai", "33", "194C", 1], ["Orion Staffing Services", "Bengaluru", "29", "194C", 2], ["Tech Depot Computers", "Chennai", "33", "", 0],
];
const SERVICES: [string, string, string, number][] = [   // description, SAC, unit, base rate
  ["Website maintenance", "998314", "Month", 25000], ["Consulting", "998311", "Hour", 2500], ["Software development services", "998314", "Day", 12000], ["Cloud support (L2)", "998316", "Month", 40000],
  ["UI/UX design sprint", "998391", "Sprint", 85000], ["Annual software licence", "997331", "Licence", 60000], ["Training workshop", "999293", "Day", 30000], ["Data migration services", "998313", "Day", 18000],
];
const EXPENSE_CATS: [string, number, number, number][] = [   // category, min, max, gst %
  ["Travel", 1500, 24000, 5], ["Meals & entertainment", 400, 6000, 5], ["Software & subscriptions", 2000, 38000, 18], ["Hardware & equipment", 8000, 90000, 18],
  ["Office supplies", 300, 7000, 18], ["Training", 3000, 25000, 18], ["Marketing", 5000, 60000, 18], ["Professional fees", 5000, 50000, 18],
];

async function main() {
  if (process.env.CONFIRM_DEMO !== "yes") throw new Error("This adds fake finance data. Run it only on a throw-away database, with CONFIRM_DEMO=yes.");
  if ((await db.invoice.count()) > 0) throw new Error("There are invoices already. Run it on an empty finance database (npm run db:wipe first).");
  const admin = await db.user.findFirst({ where: { roles: { some: { role: { key: "SUPER_ADMIN" } } } }, include: { roles: { include: { role: true } } } });
  if (!admin) throw new Error("No Super Admin found. Run npm run db:seed first.");
  const actor: SessionUser = { uid: admin.id, name: admin.name, email: admin.email, roles: ["SUPER_ADMIN"], onboarded: true };

  /* ---- company: made-up but valid GSTIN; limit raised while seeding, restored at the end ---- */
  const ownGstin = fakeGstin("33");
  await db.companyProfile.upsert({
    where: { id: "company" }, create: { id: "company" },
    update: {
      legalName: "Nexora Technologies Pvt Ltd", addressLine1: "Tidel Park, Taramani", city: "Chennai", pincode: "600113", stateCode: "33", gstin: ownGstin, pan: ownGstin.slice(2, 12),
      email: "accounts@nexora.example", phone: "+91 44 4000 0000", website: "nexora.example", accentColor: "#1a73e8", signatory: "Finance Team",
      bankName: "HDFC Bank", bankAccountName: "Nexora Technologies Pvt Ltd", bankAccountNo: "50200012345678", bankIfsc: "HDFC0000123", bankBranch: "Taramani", upiId: "nexora@hdfcbank",
      defaultTerms: "Payment is due within 15 days of the invoice date. Late payments attract interest at 1.5% per month.\nAll disputes are subject to Chennai jurisdiction.", defaultNotes: "Thank you for your business.",
      approvalLimit: "100000000",
    },
  });
  const company = await getCompany();

  /* ---- bank accounts ---- */
  const bank = await createAccount(actor, accountSchema.parse({ name: "HDFC Current A/c", kind: "BANK", accountNo: "50200012345678", openingBalance: "1250000", openingDate: ymd(subMonths(today, 7)) }));
  const cash = await createAccount(actor, accountSchema.parse({ name: "Petty cash", kind: "CASH", openingBalance: "25000", openingDate: ymd(subMonths(today, 7)) }));
  const bankId = (bank as { id: string }).id, cashId = (cash as { id: string }).id;

  /* ---- customers and vendors ---- */
  const customers: { id: string; name: string; state: string; gstin: string; email: string; tds: boolean; terms: number }[] = [];
  for (const [i, [name, city, state]] of CUSTOMERS.entries()) {
    const gstin = i % 7 === 6 ? "" : fakeGstin(state);   // a few unregistered buyers
    const email = `accounts@${name.toLowerCase().replace(/[^a-z]+/g, "").slice(0, 12)}.example`;
    const tds = i % 4 === 0;
    const c = await createCustomer(actor, customerSchema.parse({ name, gstin, pan: gstin ? gstin.slice(2, 12) : "", city, stateCode: state, addressLine1: `${int(1, 120)}, ${pick(["MG Road", "Anna Salai", "Park Street", "Brigade Road", "Linking Road", "Residency Road"])}`, pincode: String(int(500001, 700001)), contactName: pick(["Rahul Sharma", "Priya Nair", "Karthik Rao", "Anita Desai", "Vikram Shetty"]), email, phone: `+91 9${int(100000000, 999999999)}`, paymentTermsDays: pick([15, 30, 30, 45]), tdsApplicable: tds }));
    customers.push({ id: (c as { id: string }).id, name, state, gstin, email, tds, terms: pick([15, 30]) });
  }
  const vendors: { id: string; name: string }[] = [];
  for (const [name, city, state, section, rate] of VENDORS) {
    const v = await createVendor(actor, vendorSchema.parse({ name, city, stateCode: state, gstin: fakeGstin(state), pan: "", tdsSection: section, tdsRate: rate, paymentTermsDays: 30, email: `billing@${name.toLowerCase().replace(/[^a-z]+/g, "").slice(0, 10)}.example`, addressLine1: `${int(1, 90)}, Industrial Estate` }));
    vendors.push({ id: (v as { id: string }).id, name });
  }

  /* ---- 30 invoices across every status ---- */
  const plan: string[] = [...Array(3).fill("DRAFT"), ...Array(2).fill("CANCELLED"), ...Array(10).fill("PAID"), ...Array(4).fill("PARTIAL"), ...Array(5).fill("SENT"), ...Array(2).fill("VIEWED"), ...Array(4).fill("OVERDUE")];
  const dayFor = (s: string) => (s === "SENT" || s === "VIEWED" ? int(1, 8) : s === "OVERDUE" ? int(40, 95) : s === "DRAFT" ? int(0, 3) : int(20, 175));
  const invoiceIds: { id: string; status: string; total: number; customer: (typeof customers)[number]; date: Date; taxable: number }[] = [];
  for (const [n, status] of plan.entries()) {
    const c = customers[n % customers.length]!;
    const date = subDays(today, dayFor(status));
    const doc = defaultDoc(company, date);
    doc.billTo = { name: c.name, addressLine1: "", addressLine2: "", city: CUSTOMERS.find((x) => x[0] === c.name)![1], stateCode: c.state, pincode: "", gstin: c.gstin, pan: c.gstin.slice(2, 12), email: c.email, phone: "", contactName: "Accounts Payable" };
    doc.customerId = c.id;
    doc.placeOfSupply = c.state;
    doc.dueDate = status === "OVERDUE" ? ymd(addDays(date, 15)) : ymd(addDays(date, status === "SENT" || status === "VIEWED" ? int(7, 25) : c.terms));
    doc.template = pick(["MINIMAL", "MINIMAL", "CLASSIC", "COMPACT"] as const);
    doc.poReference = rnd() < 0.4 ? `PO-${int(1000, 9999)}` : "";
    const lines = int(1, 3);
    doc.items = Array.from({ length: lines }, () => {
      const [description, hsn, unit, rate] = pick(SERVICES);
      const qty = unit === "Month" ? int(1, 6) : unit === "Hour" ? int(8, 60) : int(1, 12);
      return { ...emptyItem(), description, hsn, unit, quantity: String(qty), rate: String(Math.round(rate * (0.85 + rnd() * 0.4) / 50) * 50), gstRate: rnd() < 0.85 ? "18" : "12", discountPct: rnd() < 0.2 ? "5" : "" };
    });
    if (n === 7) { doc.items[0] = { ...doc.items[0]!, taxType: "EXEMPT", gstRate: "0", description: "Training (exempt: recognised institution)" }; }
    if (status === "DRAFT") { await saveInvoice(actor, { mode: "draft", doc }); continue; }
    const inv = await saveInvoice(actor, { mode: "issue", doc }) as unknown as { id: string; total: number; taxableValue?: number; totals: { taxableValue: string } };
    const total = Number(inv.total);
    invoiceIds.push({ id: inv.id, status, total, customer: c, date, taxable: Number(inv.totals.taxableValue) });
    await db.invoice.update({ where: { id: inv.id }, data: { sentAt: date, sentTo: c.email, ...(status === "VIEWED" || status === "PAID" || status === "PARTIAL" ? { viewedAt: addDays(date, 1) } : {}) } });
    if (status === "VIEWED") await db.invoice.update({ where: { id: inv.id }, data: { status: "VIEWED" } });
    if (status === "CANCELLED") await cancelInvoice(actor, inv.id, "Issued to the wrong entity; re-issued separately.");
    if (status === "PAID" || status === "PARTIAL") {
      const share = status === "PAID" ? 1 : 0.4 + rnd() * 0.3;
      const tds = c.tds && status === "PAID" ? Math.round(inv.totals.taxableValue ? Number(inv.totals.taxableValue) * 0.1 : 0) : 0;
      const amount = Math.max(1, Math.round(total * share) - tds);
      const paidOn = ymd(addDays(date, Math.min(int(5, 40), Math.max(0, Math.floor((today.getTime() - date.getTime()) / 864e5)))));
      await recordInvoicePayment(actor, inv.id, invoicePaymentSchema.parse({ amount: String(amount), tdsAmount: String(tds), paidOn, method: pick(["BANK_TRANSFER", "UPI", "BANK_TRANSFER"]), reference: `UTR${int(10000000, 99999999)}`, bankAccountId: bankId }));
    }
  }
  // one export invoice in US dollars (zero-rated under LUT)
  {
    const date = subDays(today, 12);
    const doc = defaultDoc(company, date);
    doc.billTo = { name: "Brightwave Inc", addressLine1: "500 Market Street", addressLine2: "", city: "San Francisco, CA", stateCode: "", pincode: "94105", gstin: "", pan: "", email: "ap@brightwave.example", phone: "", contactName: "Accounts" };
    doc.placeOfSupply = "96"; doc.currency = "USD"; doc.exchangeRate = "83.250000";
    doc.items = [{ ...emptyItem(), description: "Software development services (export, under LUT)", hsn: "998314", unit: "Month", quantity: "2", rate: "4500", taxType: "ZERO_RATED", gstRate: "0" }];
    doc.notes = "Export of services under Letter of Undertaking. No IGST charged.";
    await saveInvoice(actor, { mode: "issue", doc, saveCustomer: false });
  }

  /* ---- expenses: 6 months ---- */
  const people = await db.user.findMany({ where: { status: "ACTIVE" }, include: { profile: true }, take: 12 });
  const sixMonthsAgo = subMonths(today, 6);
  for (let k = 0; k < 72; k++) {
    const [category, min, max, gstPct] = pick(EXPENSE_CATS);
    const date = new Date(sixMonthsAgo.getTime() + rnd() * (today.getTime() - sixMonthsAgo.getTime()));
    const amount = Math.round((min + rnd() * (max - min)) / 10) * 10;
    const claimant = people.length ? pick(people) : null;
    const gst = Math.round((amount * gstPct) / (100 + gstPct));
    const e = await createExpense(actor, expenseSchema.parse({ claimantId: claimant?.id ?? null, departmentId: claimant?.profile?.departmentId ?? null, project: rnd() < 0.3 ? pick(["Atlas", "Zephyr", "Helios"]) : "", category, vendorName: pick(["Uber", "Amazon Business", "IndiGo", "Taj Hotels", "Zomato", "Udemy", "Google Workspace", "Local vendor"]), description: `${category}: ${pick(["client visit", "team offsite", "subscription renewal", "equipment", "supplies", "campaign", "workshop"])}`, expenseDate: ymd(date), amount: String(amount), gstAmount: rnd() < 0.7 ? String(gst) : "0", reimbursable: !!claimant })) as unknown as { id: string };
    const age = (today.getTime() - date.getTime()) / 864e5;
    const roll = rnd();
    if (age < 10 && roll < 0.6) continue;                       // recent: still submitted
    if (roll < 0.08) { await decideExpense(actor, e.id, { decision: "REJECT", note: "Receipt missing; please resubmit." }); continue; }
    await decideExpense(actor, e.id, { decision: "APPROVE", note: "" });
    if (claimant && age > 12 && roll < 0.9) await payClaim(actor, e.id, paymentSchema.parse({ amount: String(amount), paidOn: ymd(addDays(date, int(5, 10))), method: "BANK_TRANSFER", reference: `NEFT${int(100000, 999999)}`, bankAccountId: bankId }));
  }

  /* ---- bills ---- */
  const billPlan = [-170, -150, -125, -110, -95, -80, -66, -50, -38, -28, -20, -14, -9, -4];
  const bills: string[] = [];
  for (const [i, off] of billPlan.entries()) {
    const v = vendors[i % vendors.length]!;
    const vendorRow = VENDORS[i % VENDORS.length]!;
    const date = addDays(today, off);
    const taxable = Math.round((8000 + rnd() * 230000) / 100) * 100;
    const due = i === 11 ? addDays(today, 4) : i === 12 ? addDays(today, 6) : addDays(date, 30);   // two bills fall due this week
    const b = await createBill(actor, billSchema.parse({ vendorId: v.id, vendorBillNo: `INV-${int(1000, 9999)}`, billDate: ymd(date), dueDate: ymd(due), category: pick(["Rent & utilities", "Software & subscriptions", "Professional fees", "Marketing", "Hardware & equipment"]), taxable: String(taxable), gstRate: vendorRow[1] === "Chennai" ? 18 : 18, tdsSection: vendorRow[3], itcEligible: rnd() < 0.9 })) as unknown as { id: string; total: number };
    bills.push(b.id);
    if (i === 13) continue;                                    // newest bill stays pending approval
    await approveBill(actor, b.id, "");
    if (off < -25 && i % 3 !== 2) await payBill(actor, b.id, paymentSchema.parse({ amount: String(Math.round(Number(b.total) * (i % 4 === 0 ? 0.5 : 1))), paidOn: ymd(addDays(date, int(10, 28))), method: "BANK_TRANSFER", reference: `NEFT${int(100000, 999999)}`, bankAccountId: bankId }));
  }

  /* ---- budgets for this financial year (Engineering Q3 is deliberately tight so the dashboard shows an overrun) ---- */
  const depts = await db.department.findMany({ take: 4, orderBy: { name: "asc" } });
  const fy = today.getMonth() >= 3 ? `${today.getFullYear()}-${String((today.getFullYear() + 1) % 100).padStart(2, "0")}` : `${today.getFullYear() - 1}-${String(today.getFullYear() % 100).padStart(2, "0")}`;
  for (const d of depts) for (const q of [1, 2, 3, 4]) await createBudget(actor, budgetSchema.parse({ fy, quarter: q, departmentId: d.id, category: "", planned: String(d.name === "Engineering" && q === 3 ? 20000 : int(2, 9) * 100000), note: "Demo budget" }));
  await createBudget(actor, budgetSchema.parse({ fy, quarter: 3, project: "Atlas", category: "", planned: "150000", note: "Project budget" }));

  /* ---- a few manual bank lines (left unreconciled so the reconciliation view has something to do) ---- */
  for (const [label, amt, off] of [["Bank charges", -590, -40], ["Interest credited", 4120, -33], ["Rent: Skyline Office Spaces", -85000, -27], ["Cash deposit", 30000, -21], ["Bank charges", -472, -9]] as const)
    await createEntry(actor, entrySchema.parse({ accountId: bankId, entryDate: ymd(addDays(today, off)), description: label, reference: "", amount: String(amt) }));
  await createEntry(actor, entrySchema.parse({ accountId: cashId, entryDate: ymd(subDays(today, 6)), description: "Petty cash: courier and snacks", reference: "", amount: "-1850" }));

  /* ---- controls back to normal, then two payments above the limit so the second-approver queue has work ---- */
  await db.companyProfile.update({ where: { id: "company" }, data: { approvalLimit: "50000" } });
  const open = invoiceIds.find((i) => i.status === "SENT" && i.total > 60000) ?? invoiceIds.find((i) => i.status === "SENT");
  if (open) await recordInvoicePayment(actor, open.id, invoicePaymentSchema.parse({ amount: String(Math.round(open.total)), paidOn: ymd(subDays(today, 1)), method: "BANK_TRANSFER", reference: "UTR-PENDING-DEMO", bankAccountId: bankId })).catch((e) => console.warn("pending receipt:", e.message));
  const unpaid = await db.bill.findFirst({ where: { status: "APPROVED", total: { gt: 60000 } } });
  if (unpaid) await payBill(actor, unpaid.id, paymentSchema.parse({ amount: String(D(unpaid.total).minus(unpaid.tdsAmount).toFixed(2)), paidOn: ymd(today), method: "BANK_TRANSFER", reference: "NEFT-PENDING-DEMO", bankAccountId: bankId })).catch((e) => console.warn("pending bill payment:", e.message));

  const counts = { customers: await db.customer.count(), vendors: await db.vendor.count(), invoices: await db.invoice.count(), expenses: await db.expense.count(), bills: await db.bill.count(), ledger: await db.taxLedgerEntry.count() };
  console.log("Finance demo data created:", counts);
}
main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
