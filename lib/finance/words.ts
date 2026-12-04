/** Amount in words. Indian system (lakh / crore) for rupees, international (million / billion) for other currencies. Pure, no dependencies on the database. */
import { D, r2 } from "./money";

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

// BigInt() calls rather than 0n literals: the project compiles to ES2017.
const ZERO = BigInt(0), THOUSAND = BigInt(1000), CRORE = BigInt(10000000);

/** 0-999 to words. */
function below1000(n: number): string {
  const parts: string[] = [];
  if (n >= 100) { parts.push(`${ONES[Math.floor(n / 100)]} Hundred`); n %= 100; }
  if (n >= 20) { parts.push(n % 10 ? `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}` : TENS[Math.floor(n / 10)]!); }
  else if (n > 0) parts.push(ONES[n]!);
  return parts.join(" ");
}

/** A whole number (as a decimal string, so it can be huge) to Indian words: crore, lakh, thousand, hundred. */
export function integerToIndianWords(int: string): string {
  const n = BigInt(int);
  if (n === ZERO) return "Zero";
  const crore = n / CRORE;
  let rest = Number(n % CRORE);
  const out: string[] = [];
  if (crore > ZERO) out.push(`${crore > BigInt(999) ? integerToIndianWords(crore.toString()) : below1000(Number(crore))} Crore`);
  const lakh = Math.floor(rest / 100000); rest %= 100000;
  if (lakh) out.push(`${below1000(lakh)} Lakh`);
  const thousand = Math.floor(rest / 1000); rest %= 1000;
  if (thousand) out.push(`${below1000(thousand)} Thousand`);
  if (rest) out.push(below1000(rest));
  return out.join(" ");
}

export function integerToInternationalWords(int: string): string {
  const n = BigInt(int);
  if (n === ZERO) return "Zero";
  const units = ["", "Thousand", "Million", "Billion", "Trillion"];
  const groups: number[] = [];
  let rest = n;
  while (rest > ZERO) { groups.push(Number(rest % THOUSAND)); rest /= THOUSAND; }
  const out: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) if (groups[i]) out.push(`${below1000(groups[i]!)}${units[i] ? " " + units[i] : ""}`);
  return out.join(" ");
}

const CURRENCIES: Record<string, { major: string; minor: string; indian: boolean }> = {
  INR: { major: "Rupees", minor: "Paise", indian: true },
  USD: { major: "US Dollars", minor: "Cents", indian: false },
  EUR: { major: "Euros", minor: "Cents", indian: false },
  GBP: { major: "Pounds", minor: "Pence", indian: false },
  AED: { major: "UAE Dirhams", minor: "Fils", indian: false },
  SGD: { major: "Singapore Dollars", minor: "Cents", indian: false },
  AUD: { major: "Australian Dollars", minor: "Cents", indian: false },
  CAD: { major: "Canadian Dollars", minor: "Cents", indian: false },
};

/**
 * 118000      -> "Rupees One Lakh Eighteen Thousand Only"
 * 1234.5      -> "Rupees One Thousand Two Hundred Thirty Four and Fifty Paise Only"
 */
export function amountInWords(amount: string | number, currency = "INR"): string {
  const c = CURRENCIES[currency] ?? { major: currency, minor: "Cents", indian: false };
  const d = r2(D(amount));
  const neg = d.isNegative();
  const [int, frac] = d.abs().toFixed(2).split(".");
  const words = c.indian ? integerToIndianWords(int!) : integerToInternationalWords(int!);
  const paise = Number(frac);
  const minor = paise ? ` and ${below1000(paise)} ${c.minor}` : "";
  return `${neg ? "Minus " : ""}${c.major} ${words}${minor} Only`;
}
