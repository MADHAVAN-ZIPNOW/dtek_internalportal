/**
 * The invoice document: the single shape used by the AI extraction, the editable form, the live preview, saving and the PDF.
 * Everything a person types is a string (so a half-typed number never breaks the form); the server parses and recomputes it.
 */
import { z } from "zod";
import { isValidGstin, isValidIfsc, isValidPan, normGstin, normPan } from "./india";

export const TEMPLATES = ["MINIMAL", "CLASSIC", "COMPACT"] as const;
export type Template = (typeof TEMPLATES)[number];
export const TAX_TYPES = ["TAXABLE", "EXEMPT", "NIL_RATED", "ZERO_RATED"] as const;
export const UNITS = ["Nos", "Month", "Hour", "Day", "Year", "Kg", "Litre", "Metre", "Set", "Licence", "Service"];

const str = (max = 300) => z.string().trim().max(max).default("");

export const partySchema = z.object({
  name: str(160), addressLine1: str(200), addressLine2: str(200), city: str(80), stateCode: str(2), pincode: str(10),
  gstin: str(15), pan: str(10), email: str(120), phone: str(30), contactName: str(120),
});
export type Party = z.infer<typeof partySchema>;
export const emptyParty = (): Party => ({ name: "", addressLine1: "", addressLine2: "", city: "", stateCode: "", pincode: "", gstin: "", pan: "", email: "", phone: "", contactName: "" });

export const sellerSchema = partySchema.extend({
  tradeName: str(160), logoUrl: str(500), signatureUrl: str(500),
  bankName: str(120), bankAccountName: str(120), bankAccountNo: str(40), bankIfsc: str(20), bankBranch: str(120), upiId: str(80), website: str(120),
});
export type Seller = z.infer<typeof sellerSchema>;

export const itemSchema = z.object({
  description: z.string().trim().max(500).default(""),
  hsn: str(10),
  quantity: z.string().trim().default("1"),
  unit: str(20),
  rate: z.string().trim().default(""),
  discountPct: z.string().trim().default(""),
  discount: z.string().trim().default(""),
  gstRate: z.string().trim().default("18"),
  taxType: z.enum(TAX_TYPES).default("TAXABLE"),
});
export type Item = z.infer<typeof itemSchema>;
export const emptyItem = (): Item => ({ description: "", hsn: "", quantity: "1", unit: "Nos", rate: "", discountPct: "", discount: "", gstRate: "18", taxType: "TAXABLE" });

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date");

/** What the form holds and what the preview draws. */
export const invoiceDocSchema = z.object({
  seller: sellerSchema,
  billTo: partySchema,
  shipTo: partySchema.nullable().default(null),
  customerId: z.string().nullable().default(null),
  invoiceDate: day,
  dueDate: day,
  placeOfSupply: str(2),
  reverseCharge: z.boolean().default(false),
  poReference: str(80),
  currency: z.string().trim().length(3).default("INR"),
  exchangeRate: z.string().trim().default("1"),
  items: z.array(itemSchema).default([]),
  terms: str(4000),
  notes: str(2000),
  signatory: str(120),
  template: z.enum(TEMPLATES).default("MINIMAL"),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).or(z.literal("")).default(""),
  irn: str(80),
  irnQr: str(4000),
  poDate: str(10),
});
export type InvoiceDoc = z.infer<typeof invoiceDocSchema>;

/** Strict validation used when an invoice is issued (a draft may be incomplete; an issued invoice may not). Returns field -> message. */
export function validateForIssue(doc: InvoiceDoc): Record<string, string> {
  const e: Record<string, string> = {};
  if (!doc.seller.name) e["seller.name"] = "Company name is missing (Finance settings).";
  if (!doc.seller.stateCode) e["seller.stateCode"] = "Your state is missing (Finance settings). It decides CGST/SGST or IGST.";
  if (doc.seller.gstin && !isValidGstin(doc.seller.gstin)) e["seller.gstin"] = "Your GSTIN is not valid (Finance settings).";
  if (!doc.billTo.name) e["billTo.name"] = "Customer name is required.";
  if (doc.billTo.gstin && !isValidGstin(doc.billTo.gstin)) e["billTo.gstin"] = "This GSTIN is not valid. Check the 15 characters or leave it empty for an unregistered buyer.";
  if (doc.billTo.pan && !isValidPan(doc.billTo.pan)) e["billTo.pan"] = "This PAN is not valid.";
  if (doc.shipTo?.gstin && !isValidGstin(doc.shipTo.gstin)) e["shipTo.gstin"] = "This GSTIN is not valid.";
  if (!doc.placeOfSupply) e.placeOfSupply = "Choose the place of supply.";
  if (doc.dueDate < doc.invoiceDate) e.dueDate = "The due date cannot be before the invoice date.";
  if (!doc.items.length) e.items = "Add at least one line item.";
  doc.items.forEach((it, i) => {
    if (!it.description.trim()) e[`items.${i}.description`] = "Describe the item.";
    if (!(Number(it.quantity) > 0)) e[`items.${i}.quantity`] = "Quantity must be more than 0.";
    if (it.rate === "" || !(Number(it.rate) >= 0)) e[`items.${i}.rate`] = "Enter the rate.";
    if (it.taxType === "TAXABLE" && (it.gstRate.trim() === "" || !(Number(it.gstRate) >= 0 && Number(it.gstRate) <= 40))) e[`items.${i}.gstRate`] = "Enter the GST % (0 to 40). Use Exempt or Nil-rated for no tax.";
    if (it.discountPct && !(Number(it.discountPct) >= 0 && Number(it.discountPct) <= 100)) e[`items.${i}.discountPct`] = "Discount must be 0 to 100%.";
  });
  if (doc.currency !== "INR" && !(Number(doc.exchangeRate) > 0)) e.exchangeRate = "Enter the exchange rate to INR.";
  if (doc.seller.bankIfsc && !isValidIfsc(doc.seller.bankIfsc)) e["seller.bankIfsc"] = "IFSC looks wrong.";
  return e;
}

/** Clean obvious formatting in identifiers before saving. */
export function normaliseDoc(doc: InvoiceDoc): InvoiceDoc {
  const fix = (p: Party): Party => ({ ...p, gstin: normGstin(p.gstin), pan: normPan(p.pan) });
  return { ...doc, seller: { ...doc.seller, ...fix(doc.seller), bankIfsc: doc.seller.bankIfsc.toUpperCase().trim() }, billTo: fix(doc.billTo), shipTo: doc.shipTo ? fix(doc.shipTo) : null, currency: doc.currency.toUpperCase() };
}

/* ------------------------------------------------------------------ AI extraction result */

/**
 * What the model may return. It never returns an amount in total, a tax, a GSTIN it was not given, or an address it was not given:
 * a value it cannot find is null and the field name goes in `missing`. Numbers here are only the ones written in the admin's own words.
 */
export const aiItemSchema = z.object({
  description: z.string().nullable().default(null),
  hsn: z.string().nullable().default(null),
  quantity: z.number().nullable().default(null),
  unit: z.string().nullable().default(null),
  rate: z.number().nullable().default(null),
  discountPct: z.number().nullable().default(null),
  discountAmount: z.number().nullable().default(null),
  gstRate: z.number().nullable().default(null),
  taxType: z.enum(TAX_TYPES).nullable().default(null),
});
export const aiExtractionSchema = z.object({
  buyer: z.object({
    name: z.string().nullable().default(null), addressLine1: z.string().nullable().default(null), addressLine2: z.string().nullable().default(null),
    city: z.string().nullable().default(null), state: z.string().nullable().default(null), pincode: z.string().nullable().default(null),
    gstin: z.string().nullable().default(null), pan: z.string().nullable().default(null), email: z.string().nullable().default(null), phone: z.string().nullable().default(null), contactName: z.string().nullable().default(null),
  }).default({ name: null, addressLine1: null, addressLine2: null, city: null, state: null, pincode: null, gstin: null, pan: null, email: null, phone: null, contactName: null }),
  shipTo: z.object({ name: z.string().nullable().default(null), addressLine1: z.string().nullable().default(null), city: z.string().nullable().default(null), state: z.string().nullable().default(null), pincode: z.string().nullable().default(null), gstin: z.string().nullable().default(null) }).nullable().default(null),
  items: z.array(aiItemSchema).default([]),
  invoiceDate: z.string().nullable().default(null),
  dueDate: z.string().nullable().default(null),
  dueInDays: z.number().nullable().default(null),
  placeOfSupply: z.string().nullable().default(null),
  reverseCharge: z.boolean().nullable().default(null),
  poReference: z.string().nullable().default(null),
  currency: z.string().nullable().default(null),
  exchangeRate: z.number().nullable().default(null),
  defaultGstRate: z.number().nullable().default(null),
  notes: z.string().nullable().default(null),
  terms: z.string().nullable().default(null),
  /** Dotted field names the admin must still provide, e.g. "buyer.gstin", "items.0.hsn". */
  missing: z.array(z.string()).default([]),
  /** Fields the model filled but is not sure about. */
  uncertain: z.array(z.string()).default([]),
  /** A short question to ask the admin about anything unclear. */
  questions: z.array(z.string()).default([]),
});
export type AiExtraction = z.infer<typeof aiExtractionSchema>;
