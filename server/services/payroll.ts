import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, notFound } from "@/lib/api";
import type { SessionUser } from "@/lib/session";

export const reimbursementCategories = ["Travel", "Meals", "Internet & phone", "Learning", "Equipment", "Medical", "Other"] as const;
export const reimbursementInput = z.object({
  title: z.string().trim().min(3, "Give the claim a short title").max(120),
  category: z.enum(reimbursementCategories, { error: "Choose a category" }),
  amount: z.coerce.number({ error: "Enter the amount" }).positive("Amount must be more than zero").max(1_000_000, "Amount is too large"),
});

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (m: number) => MONTHS[m - 1] ?? "";
const r2 = (n: number) => Math.round(n * 100) / 100;

type Slip = { id: string; month: number; year: number; basic: number; hra: number; allowances: number; bonus: number; pf: number; tax: number; otherDeductions: number; netPay: number; paidOn: Date };
const shape = (p: Slip) => {
  const gross = p.basic + p.hra + p.allowances + p.bonus;
  const deductions = p.pf + p.tax + p.otherDeductions;
  return { ...p, gross: r2(gross), deductions: r2(deductions), period: `${monthName(p.month)} ${p.year}` };
};

/** Every payroll query is scoped to the signed-in user: there is no way to ask for someone else's data. */
export async function listPayslips(user: SessionUser, year?: number) {
  const rows = await db.payslip.findMany({ where: { userId: user.uid, ...(year ? { year } : {}) }, orderBy: [{ year: "desc" }, { month: "desc" }] });
  const all = await db.payslip.findMany({ where: { userId: user.uid }, select: { year: true }, distinct: ["year"], orderBy: { year: "desc" } });
  return { items: rows.map(shape), years: all.map((a) => a.year) };
}
export async function getPayslip(user: SessionUser, id: string) {
  const p = await db.payslip.findFirst({ where: { id, userId: user.uid } });
  if (!p) throw notFound("Payslip not found.");
  const prof = await db.employeeProfile.findUnique({ where: { userId: user.uid }, include: { department: true, designation: true, location: true, user: { select: { name: true, email: true } } } });
  return {
    ...shape(p),
    employee: { name: prof?.user.name ?? user.name, email: prof?.user.email ?? user.email, code: prof?.employeeCode ?? "", department: prof?.department.name ?? "", designation: prof?.designation.title ?? "", location: prof?.location.name ?? "", joinedOn: prof?.joinedOn ?? null },
    inWords: rupeesInWords(p.netPay),
  };
}

export async function salaryStructure(user: SessionUser) {
  const p = await db.payslip.findFirst({ where: { userId: user.uid }, orderBy: [{ year: "desc" }, { month: "desc" }] });
  if (!p) return { structure: null };
  const monthly = [
    { name: "Basic salary", value: p.basic }, { name: "House rent allowance", value: p.hra }, { name: "Special allowances", value: p.allowances }, { name: "Employer PF contribution", value: p.pf },
  ];
  const monthlyCtc = monthly.reduce((s, c) => s + c.value, 0);
  return { structure: { asOf: `${monthName(p.month)} ${p.year}`, monthly, monthlyCtc: r2(monthlyCtc), annualCtc: r2(monthlyCtc * 12), annual: monthly.map((c) => ({ ...c, value: r2(c.value * 12) })) } };
}

export const listBenefits = () => db.benefit.findMany({ where: { active: true }, orderBy: { name: "asc" } });

export const listReimbursements = (user: SessionUser) => db.reimbursement.findMany({ where: { userId: user.uid }, orderBy: { submittedOn: "desc" } });
export const createReimbursement = (user: SessionUser, i: z.infer<typeof reimbursementInput>) => db.reimbursement.create({ data: { ...i, amount: r2(i.amount), userId: user.uid } });

/** Indian financial year: April to March. fy = the starting year (2025 = FY 2025-26). */
export const fyLabel = (fy: number) => `${fy}-${String((fy + 1) % 100).padStart(2, "0")}`;
export async function taxSummaries(user: SessionUser) {
  const slips = await db.payslip.findMany({ where: { userId: user.uid }, orderBy: [{ year: "asc" }, { month: "asc" }] });
  const map = new Map<number, Slip[]>();
  for (const s of slips) { const fy = s.month >= 4 ? s.year : s.year - 1; map.set(fy, [...(map.get(fy) ?? []), s]); }
  return [...map.entries()].sort((a, b) => b[0] - a[0]).map(([fy, ps]) => summary(fy, ps));
}
function summary(fy: number, ps: Slip[]) {
  const sum = (k: keyof Slip) => r2(ps.reduce((s, p) => s + (p[k] as number), 0));
  const gross = r2(ps.reduce((s, p) => s + p.basic + p.hra + p.allowances + p.bonus, 0));
  return { fy, label: fyLabel(fy), months: ps.length, basic: sum("basic"), hra: sum("hra"), allowances: sum("allowances"), bonus: sum("bonus"), gross, pf: sum("pf"), tax: sum("tax"), otherDeductions: sum("otherDeductions"), net: sum("netPay"), complete: ps.length === 12 };
}
export async function taxSummary(user: SessionUser, fy: number) {
  const all = await taxSummaries(user);
  const s = all.find((x) => x.fy === fy);
  if (!s) throw notFound("No payslips for that financial year.");
  return s;
}

/* ---------- Amount in words (Indian numbering) ---------- */
const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const below100 = (n: number) => (n < 20 ? ones[n]! : `${tens[Math.floor(n / 10)]}${n % 10 ? " " + ones[n % 10] : ""}`);
const below1000 = (n: number) => (n >= 100 ? `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? " " + below100(n % 100) : ""}` : below100(n));
export function rupeesInWords(amount: number) {
  let n = Math.floor(Math.abs(amount));
  const paise = Math.round((Math.abs(amount) - n) * 100);
  if (n === 0 && paise === 0) return "Rupees Zero Only";
  const parts: string[] = [];
  for (const [div, name] of [[10_000_000, "Crore"], [100_000, "Lakh"], [1000, "Thousand"]] as const) {
    const q = Math.floor(n / div);
    if (q) parts.push(`${below1000(q)} ${name}`);
    n %= div;
  }
  if (n) parts.push(below1000(n));
  return `Rupees ${parts.join(" ")}${paise ? ` and ${below100(paise)} Paise` : ""} Only`;
}

/* ---------- Standalone printable HTML ---------- */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const inr = (n: number) => new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const css = `body{font-family:Segoe UI,Arial,sans-serif;color:#111827;margin:0;padding:32px;background:#f3f4f6}.sheet{max-width:780px;margin:auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:32px}h1{font-size:20px;margin:0}h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#4f46e5;margin:24px 0 8px}.top{display:flex;justify-content:space-between;border-bottom:2px solid #4f46e5;padding-bottom:14px}.muted{color:#6b7280;font-size:12px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:7px 8px;border-bottom:1px solid #eee;text-align:left}td.n,th.n{text-align:right}.tot td{font-weight:600;background:#f9fafb}.net{margin-top:20px;background:#eef0ff;border-radius:10px;padding:14px 16px;display:flex;justify-content:space-between;font-size:16px;font-weight:700}.grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px;font-size:13px}@media print{body{background:#fff;padding:0}.sheet{border:0;padding:0}}`;
const head = (title: string, sub: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body><div class="sheet"><div class="top"><div><h1>Nexora Technologies Pvt. Ltd.</h1><div class="muted">Chennai, India</div></div><div style="text-align:right"><strong>${esc(title)}</strong><div class="muted">${esc(sub)}</div></div></div>`;

export function payslipHtml(p: Awaited<ReturnType<typeof getPayslip>>) {
  const e = p.employee;
  const row = (a: string, v: number) => `<tr><td>${a}</td><td class="n">${inr(v)}</td></tr>`;
  return `${head("Payslip", p.period)}
<h2>Employee</h2><div class="grid"><div>Name: <b>${esc(e.name)}</b></div><div>Employee ID: <b>${esc(e.code)}</b></div><div>Designation: ${esc(e.designation)}</div><div>Department: ${esc(e.department)}</div><div>Location: ${esc(e.location)}</div><div>Paid on: ${p.paidOn.toISOString().slice(0, 10)}</div></div>
<h2>Earnings</h2><table>${row("Basic salary", p.basic)}${row("House rent allowance", p.hra)}${row("Special allowances", p.allowances)}${p.bonus ? row("Bonus", p.bonus) : ""}<tr class="tot"><td>Gross earnings</td><td class="n">${inr(p.gross)}</td></tr></table>
<h2>Deductions</h2><table>${row("Provident fund", p.pf)}${row("Income tax (TDS)", p.tax)}${p.otherDeductions ? row("Other deductions", p.otherDeductions) : ""}<tr class="tot"><td>Total deductions</td><td class="n">${inr(p.deductions)}</td></tr></table>
<div class="net"><span>Net pay</span><span>INR ${inr(p.netPay)}</span></div><p class="muted">${esc(p.inWords)}</p><p class="muted">This is a system-generated payslip and does not require a signature. Confidential.</p></div></body></html>`;
}

export function taxHtml(s: Awaited<ReturnType<typeof taxSummary>>, name: string, code: string) {
  const row = (a: string, v: number) => `<tr><td>${a}</td><td class="n">${inr(v)}</td></tr>`;
  return `${head("Annual tax summary (Form 16 style)", `Financial year ${s.label}`)}
<h2>Employee</h2><div class="grid"><div>Name: <b>${esc(name)}</b></div><div>Employee ID: <b>${esc(code)}</b></div><div>Months covered: ${s.months}</div><div>Assessment: FY ${esc(s.label)}</div></div>
<h2>Income</h2><table>${row("Basic salary", s.basic)}${row("House rent allowance", s.hra)}${row("Special allowances", s.allowances)}${row("Bonus", s.bonus)}<tr class="tot"><td>Gross salary</td><td class="n">${inr(s.gross)}</td></tr></table>
<h2>Deductions and tax</h2><table>${row("Provident fund", s.pf)}${row("Tax deducted at source (TDS)", s.tax)}${row("Other deductions", s.otherDeductions)}</table>
<div class="net"><span>Net salary paid</span><span>INR ${inr(s.net)}</span></div>
<p class="muted">${s.complete ? "" : "Partial year: only the months with a processed payslip are included. "}This summary is computed from your payslips for reference; the official Form 16 is issued by Finance after year end.</p></div></body></html>`;
}

export function assertFy(v: string) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 2000 || n > 2100) throw badRequest("Invalid financial year.");
  return n;
}
