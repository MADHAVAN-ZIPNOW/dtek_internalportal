/**
 * Checks that run on whatever the AI returned, in plain code. The model only reads the admin's words; this decides what is allowed through.
 * Rule: an identifier or an amount is accepted only if it can be found in the admin's own text. Otherwise it is dropped and the field is asked for.
 */
import { addDays, format } from "date-fns";
import { isValidGstin, isValidPan, normGstin, normPan, stateCodeOf, gstinState } from "./india";
import { emptyItem, emptyParty, type AiExtraction, type InvoiceDoc, type Item, type Party } from "./invoice-schema";

export type Flag = "missing" | "uncertain";
export type Flags = Record<string, Flag>;

/** Every number the admin wrote, as plain numbers: "25,000" -> 25000, "2.5 lakh" -> 250000, "25k" -> 25000, "1.2 cr" -> 12000000, "18%" -> 18. */
export function numbersIn(text: string): Set<number> {
  const out = new Set<number>();
  const re = /(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l|crores?|cr|m|million)?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const base = Number(m[1]!.replace(/,/g, ""));
    if (!Number.isFinite(base)) continue;
    out.add(base);
    const unit = (m[2] ?? "").toLowerCase();
    const mult = unit === "k" || unit === "thousand" ? 1e3 : /^(l|lakh|lakhs|lac|lacs)$/.test(unit) ? 1e5 : /^(cr|crore|crores)$/.test(unit) ? 1e7 : unit === "m" || unit === "million" ? 1e6 : 0;
    if (mult) out.add(Math.round(base * mult * 100) / 100);
  }
  // number words that people really write
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, eleven: 11, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90, hundred: 100, half: 0.5 };
  for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) if (w in words) out.add(words[w]!);
  return out;
}
const found = (nums: Set<number>, v: number) => nums.has(v) || nums.has(Math.round(v * 100) / 100);

const compact = (s: string) => s.replace(/\s+/g, "").toUpperCase();
const clean = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

/** Turn the model's answer into the editable form values and the list of fields that need a human. */
export function buildDraft(opts: {
  ai: AiExtraction; sourceText: string; base: InvoiceDoc; today: Date; paymentTermsDays: number;
}): { doc: InvoiceDoc; flags: Flags; notes: string[] } {
  const { ai, sourceText, base, today } = opts;
  const text = sourceText;
  const squashed = compact(text);
  const nums = numbersIn(text);
  const flags: Flags = {};
  const notes: string[] = [];
  const flag = (k: string, f: Flag) => { if (flags[k] !== "missing") flags[k] = f; };

  /* ---- buyer: identifiers must appear in the admin's text and pass their checksum ---- */
  const b = ai.buyer;
  const party: Party = emptyParty();
  party.name = clean(b.name);
  party.addressLine1 = clean(b.addressLine1);
  party.addressLine2 = clean(b.addressLine2);
  party.city = clean(b.city);
  party.contactName = clean(b.contactName);
  const inText = (v: string | null | undefined) => !!clean(v) && text.toLowerCase().includes(clean(v).toLowerCase().slice(0, 40));
  for (const k of ["addressLine1", "addressLine2", "city", "contactName"] as const) if (party[k] && !inText(party[k])) { party[k] = ""; }
  if (party.name && !inText(party.name)) flag("billTo.name", "uncertain");

  const g = normGstin(b.gstin);
  if (g) {
    if (!squashed.includes(g)) { notes.push("A GSTIN in the answer was not in your text, so it was ignored."); }
    else if (!isValidGstin(g)) { flag("billTo.gstin", "missing"); notes.push(`The GSTIN "${g}" in your text is not a valid GSTIN (the checksum fails). Please check and enter the correct one.`); }
    else party.gstin = g;
  }
  const pan = normPan(b.pan);
  if (pan && squashed.includes(pan) && isValidPan(pan)) party.pan = pan;
  const pin = clean(b.pincode).replace(/\s/g, "");
  if (/^\d{6}$/.test(pin) && squashed.includes(pin)) party.pincode = pin;
  const email = clean(b.email).toLowerCase();
  if (email && text.toLowerCase().includes(email)) party.email = email;
  const phone = clean(b.phone);
  if (phone && text.replace(/[\s-]/g, "").includes(phone.replace(/[\s-]/g, ""))) party.phone = phone;

  party.stateCode = party.gstin ? gstinState(party.gstin) : stateCodeOf(b.state);
  if (!party.name) flag("billTo.name", "missing");
  if (!party.addressLine1 && !party.city) flag("billTo.addressLine1", "missing");
  if (!party.gstin && !flags["billTo.gstin"]) flag("billTo.gstin", "missing");
  if (!party.stateCode) flag("billTo.stateCode", "missing");
  if (party.gstin && b.state && stateCodeOf(b.state) && stateCodeOf(b.state) !== party.stateCode) { flag("billTo.stateCode", "uncertain"); notes.push("The state you wrote does not match the first two digits of the GSTIN. The GSTIN state was used."); }

  /* ---- ship to ---- */
  let shipTo: Party | null = null;
  if (ai.shipTo && clean(ai.shipTo.name || ai.shipTo.addressLine1 || ai.shipTo.city)) {
    shipTo = { ...emptyParty(), name: clean(ai.shipTo.name), addressLine1: inText(ai.shipTo.addressLine1) ? clean(ai.shipTo.addressLine1) : "", city: inText(ai.shipTo.city) ? clean(ai.shipTo.city) : "", stateCode: stateCodeOf(ai.shipTo.state) };
    const sg = normGstin(ai.shipTo.gstin);
    if (sg && squashed.includes(sg) && isValidGstin(sg)) { shipTo.gstin = sg; shipTo.stateCode = gstinState(sg); }
  }

  /* ---- lines: a number is accepted only when the admin wrote it ---- */
  const items: Item[] = ai.items.map((it, i) => {
    const row = emptyItem();
    row.description = clean(it.description);
    if (!row.description) flag(`items.${i}.description`, "missing");
    row.hsn = /^\d{4,8}$/.test(clean(it.hsn)) && squashed.includes(clean(it.hsn)) ? clean(it.hsn) : "";
    row.unit = clean(it.unit) || "Nos";
    const take = (v: number | null, key: keyof Item, field: string, required: boolean) => {
      if (v === null || v === undefined) { if (required) flag(`items.${i}.${field}`, "missing"); return; }
      if (!found(nums, v)) { flag(`items.${i}.${field}`, "missing"); notes.push(`Line ${i + 1}: ${field} ${v} is not in your text, so it was left empty.`); return; }
      (row as Record<string, string>)[key] = String(v);
    };
    row.quantity = "";
    take(it.quantity, "quantity", "quantity", true);
    row.rate = "";
    take(it.rate, "rate", "rate", true);
    take(it.discountPct, "discountPct", "discountPct", false);
    take(it.discountAmount, "discount", "discountAmount", false);
    if (it.taxType) row.taxType = it.taxType;
    row.gstRate = "";
    const rate = it.gstRate ?? ai.defaultGstRate;
    if (row.taxType === "TAXABLE") {
      if (rate === null || rate === undefined) flag(`items.${i}.gstRate`, "missing");
      else if (!found(nums, rate)) { flag(`items.${i}.gstRate`, "missing"); notes.push(`Line ${i + 1}: GST ${rate}% is not in your text, so it was left empty.`); }
      else row.gstRate = String(rate);
    } else row.gstRate = "0";
    if (!row.hsn) flag(`items.${i}.hsn`, "missing");
    return row;
  });
  if (!items.length) flag("items", "missing");

  /* ---- dates, place of supply, currency: decided in code ---- */
  const isoOk = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00`).getTime());
  const invoiceDate = isoOk(ai.invoiceDate) ? ai.invoiceDate! : format(today, "yyyy-MM-dd");
  let dueDate: string;
  if (isoOk(ai.dueDate)) dueDate = ai.dueDate!;
  else if (ai.dueInDays !== null && ai.dueInDays >= 0 && found(nums, ai.dueInDays)) dueDate = format(addDays(new Date(`${invoiceDate}T00:00:00`), ai.dueInDays), "yyyy-MM-dd");
  else { dueDate = format(addDays(new Date(`${invoiceDate}T00:00:00`), opts.paymentTermsDays), "yyyy-MM-dd"); flag("dueDate", "uncertain"); notes.push(`No due date in your text: ${opts.paymentTermsDays} days from the invoice date (your default) was used.`); }

  let place = stateCodeOf(ai.placeOfSupply);
  if (!place && !ai.placeOfSupply) { place = party.stateCode; if (place) { flag("placeOfSupply", "uncertain"); notes.push("Place of supply was taken from the buyer's state."); } }
  if (!place) flag("placeOfSupply", "missing");

  const currency = /^[A-Za-z]{3}$/.test(ai.currency ?? "") ? ai.currency!.toUpperCase() : "INR";
  let exchangeRate = "1";
  if (currency !== "INR") {
    if (ai.exchangeRate !== null && found(nums, ai.exchangeRate)) exchangeRate = String(ai.exchangeRate);
    else { exchangeRate = ""; flag("exchangeRate", "missing"); }
  }
  for (const q of ai.uncertain) if (!flags[q]) flags[q] = "uncertain";
  for (const q of ai.missing) if (!flags[q] && /^(buyer|billTo|shipTo|items|dueDate|invoiceDate|placeOfSupply|exchangeRate|poReference)/.test(q)) flags[q.replace(/^buyer\./, "billTo.")] = "missing";

  const doc: InvoiceDoc = {
    ...base,
    billTo: party, shipTo, invoiceDate, dueDate, placeOfSupply: place, currency, exchangeRate,
    reverseCharge: ai.reverseCharge ?? false,
    poReference: clean(ai.poReference) && inText(ai.poReference) ? clean(ai.poReference) : "",
    items: items.length ? items : [emptyItem()],
    notes: clean(ai.notes) ? clean(ai.notes) : base.notes,
    terms: clean(ai.terms) ? clean(ai.terms) : base.terms,
  };
  return { doc, flags, notes };
}
