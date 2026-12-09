/**
 * Display formatting helpers (currency, numbers, relative time, SEC names).
 *
 * One way to write a number (see DESIGN.md, "Numbers and words"): every negative carries a true
 * minus (U+2212), never a hyphen; a signed amount or move carries "+" when it is up; compact money
 * is "$1.3M", "$4.98T", "$44K". Days and times are written by `src/lib/dates.ts`.
 */
import { dayOf, fullDay, shortDay, whenAgo } from "./dates";

/** The true minus sign, the same width as "+" in the mono face. */
export const MINUS = "\u2212";
const minus = (text: string) => (text.startsWith("-") ? `${MINUS}${text.slice(1)}` : text);

const usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usdCents = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const wholeNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

const isNum = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** $1,250,000 */
export function formatCurrency(value: number | null | undefined): string {
  return isNum(value) ? minus(usdWhole.format(value)) : "—";
}

/** $340.22 */
export function formatPrice(value: number | null | undefined): string {
  return isNum(value) ? minus(usdCents.format(value)) : "—";
}

type Unit = [size: number, suffix: string, digits: number];

/**
 * Scales a non-negative number to the largest unit it reaches, largest unit
 * first. Moves up a unit when rounding reaches 1000, so 999,999 is "1.0M",
 * not "1000K". Returns null below the smallest unit.
 */
function scaleToUnit(abs: number, units: Unit[]): string | null {
  for (let i = 0; i < units.length; i++) {
    const [size, suffix, digits] = units[i];
    if (abs < size) continue;
    const text = (abs / size).toFixed(digits);
    if (Number(text) >= 1000 && i > 0) {
      const [bigger, biggerSuffix, biggerDigits] = units[i - 1];
      return `${(abs / bigger).toFixed(biggerDigits)}${biggerSuffix}`;
    }
    return `${text}${suffix}`;
  }
  return null;
}

/** $1.3M, −$250K, $4.98T */
export function formatCompactCurrency(value: number | null | undefined): string {
  if (!isNum(value)) return "—";
  const sign = value < 0 ? MINUS : "";
  const abs = Math.abs(value);
  const scaled = scaleToUnit(abs, [
    [1e12, "T", 2],
    [1e9, "B", 1],
    [1e6, "M", 1],
    [1e3, "K", 0],
  ]);
  return scaled ? `${sign}$${scaled}` : `${sign}${usdWhole.format(abs)}`;
}

/** 1.2K, 12K, 3.4M, 1.1B (plain counts). */
export function formatCompactNumber(value: number | null | undefined): string {
  if (!isNum(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? MINUS : "";
  const scaled = scaleToUnit(abs, [
    [1e9, "B", 1],
    [1e6, "M", 1],
    // One decimal below 10K ("1.2K"), whole thousands above ("12K").
    [1e3, "K", abs >= 9950 ? 0 : 1],
  ]);
  return `${sign}${scaled ?? wholeNumber.format(abs)}`;
}

export function formatShares(value: number | null | undefined): string {
  return isNum(value) ? wholeNumber.format(value) : "—";
}

/** +1.25% / −0.40% (a value already in percent). */
export function formatPercent(value: number | null | undefined): string {
  if (!isNum(value)) return "—";
  return `${value > 0 ? "+" : ""}${minus(value.toFixed(2))}%`;
}

/** A signed compact amount: "+$3.0M" in, "−$450K" out. `direction` says which way the money went when the value itself is unsigned. */
export function formatSignedCurrency(value: number | null | undefined, direction?: 1 | -1): string {
  if (!isNum(value)) return "—";
  const way = direction ?? (value < 0 ? -1 : 1);
  return `${way < 0 ? MINUS : "+"}${formatCompactCurrency(Math.abs(value))}`;
}

/** A change given as a fraction, signed with a true minus: 0.115 → "+11.5%", -0.085 → "−8.5%". */
export function formatChange(fraction: number | null | undefined, digits = 1): string {
  if (!isNum(fraction)) return "—";
  return `${fraction > 0 ? "+" : fraction < 0 ? "\u2212" : ""}${Math.abs(fraction * 100).toFixed(digits)}%`;
}

/** A moment: "just now", "5m ago", "3h ago" under a day, then "Yesterday", "Sat", "Sep 12", "Sep 12, 2025" (see dates.ts). */
export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
  return whenAgo(iso, now);
}

/** Formats a plain YYYY-MM-DD date with its year (no timezone shift): "Sep 24, 2026". */
export function formatDay(day: string | null | undefined): string {
  return fullDay(day);
}

/** The date alone, the year only when it is not this year: "Sep 25", "Dec 31, 2025". */
export function formatShortDay(day: string | null | undefined, now: number = Date.now()): string {
  return shortDay(day, dayOf(now));
}

const KEEP_UPPER = new Set(["LLC", "LP", "LLP", "PLC", "NV", "SA", "AG", "USA", "II", "III", "IV", "CEO", "CFO"]);
const FIX_CASE: Record<string, string> = { INC: "Inc", CORP: "Corp", CO: "Co", LTD: "Ltd", JR: "Jr", SR: "Sr" };

/**
 * SEC lists reporting owners surname first, often in capitals ("KOWLZAN MARK W"). The app writes a
 * person the way people are read, given name first and in title case ("Mark W Kowlzan"):
 * capitals are title-cased, and a name is turned round only when it is plainly a person written
 * surname first (see `givenNameFirst`). Firms ("AE RED HOLDINGS, LLC") and names the rule cannot be
 * sure of keep the filing's order.
 */
export function prettifyName(name: string | null | undefined): string {
  if (!name) return "Unknown";
  // Joint filings are stored as "FIRST OWNER +2 more".
  const joint = /^(.*?)(\s\+\d+ more)$/.exec(name);
  if (joint) return prettifyName(joint[1]) + joint[2];
  return givenNameFirst(name === name.toUpperCase() ? titleCase(name) : name.trim());
}

function titleCase(name: string): string {
  return name
    .toLowerCase()
    .split(/(\s+|-|')/)
    .map((part) => {
      const upper = part.toUpperCase();
      if (KEEP_UPPER.has(upper.replace(/[.,]/g, ""))) return upper;
      const fixed = FIX_CASE[upper.replace(/[.,]/g, "")];
      if (fixed) return part.replace(/[a-z]+/i, fixed);
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join("");
}

/** Words that make a filer a firm, not a person. */
const FIRM = /\b(llc|l\.l\.c|lp|l\.p|llp|inc|corp|corporation|co|company|ltd|limited|plc|sa|ag|nv|bv|gmbh|trust|fund|funds|capital|partners|partnership|holdings?|group|management|investments?|advisors?|advisers?|ventures?|foundation|bank|insurance|pharmaceuticals?|industries|enterprises|associates|equity|assets?|securities|financial|master|offshore|international|global|systems|technologies|family|estate|trustee|opportunit(y|ies)|strategies|series)\b/i;
/** Surname particles ("van", "de la"): with one, which words are the surname is not certain. */
const PARTICLE = /^(de|da|del|della|der|di|du|dos|la|le|van|von|te|ter|st\.?|mac|bin|al|el)$/i;
const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;

/**
 * "Kowlzan Mark W" → "Mark W Kowlzan", "Allen William B Jr" → "William B Allen Jr". Only a name of
 * two or three words (plus a Jr or a numeral), with no firm word, particle, comma, digit, bracket or
 * ampersand, is turned round; anything else is returned as it came.
 */
export function givenNameFirst(name: string): string {
  const text = name.trim().replace(/\s+/g, " ");
  if (!text || /[,&()\d/+]/.test(text) || FIRM.test(text)) return text;
  const words = text.split(" ");
  const suffix = words.length > 2 && SUFFIX.test(words[words.length - 1]) ? words.pop()! : null;
  if (words.length < 2 || words.length > 3 || words.some((w) => PARTICLE.test(w))) return text;
  // The given name is a word, not an initial: "Smith J A" cannot be read with confidence.
  if (words[1].replace(/\./g, "").length < 2) return text;
  const [surname, ...given] = words;
  return [...given, surname, ...(suffix ? [suffix] : [])].join(" ");
}

export type TransactionTone = "buy" | "sell" | "neutral";

const TRANSACTION_CODES: Record<string, { label: string; tone: TransactionTone; description: string }> = {
  P: { label: "Buy", tone: "buy", description: "Open-market or private purchase" },
  S: { label: "Sell", tone: "sell", description: "Open-market or private sale" },
  A: { label: "Award", tone: "neutral", description: "Grant or award from the company" },
  M: { label: "Exercise", tone: "neutral", description: "Exercise or conversion of a derivative security" },
  X: { label: "Exercise", tone: "neutral", description: "Exercise of an in-the-money derivative" },
  C: { label: "Conversion", tone: "neutral", description: "Conversion of a derivative security" },
  F: { label: "Tax", tone: "neutral", description: "Shares withheld to pay tax or exercise price" },
  G: { label: "Gift", tone: "neutral", description: "Bona fide gift" },
  D: { label: "Disposed", tone: "neutral", description: "Disposition back to the issuer" },
  J: { label: "Other", tone: "neutral", description: "Other acquisition or disposition" },
  W: { label: "Inherited", tone: "neutral", description: "Acquired or disposed by will or inheritance" },
};

export function describeTransactionCode(code: string | null | undefined) {
  const normalized = (code ?? "").trim().toUpperCase();
  return (
    TRANSACTION_CODES[normalized] ?? {
      label: normalized ? `Code ${normalized}` : "Unknown",
      tone: "neutral" as const,
      description: "Other Form 4 transaction",
    }
  );
}

/** Link to the filing's index page on SEC EDGAR. */
export function secFilingUrl(cik: string, accessionNumber: string): string {
  const cikInt = String(Number(cik));
  return `https://www.sec.gov/Archives/edgar/data/${cikInt}/${accessionNumber.replace(/-/g, "")}/${accessionNumber}-index.htm`;
}

/**
 * The sentence with its last two words joined by a no-break space, so the
 * last word never sits alone on a line ("... into Coca-Cola." keeps "into"
 * with it). Short texts, and endings too long to move together, are left as
 * they are. Screen readers and copy treat the space as a space.
 */
export function bindLast(text: string): string {
  const end = text.trimEnd();
  const at = end.lastIndexOf(" ");
  if (at <= 0 || end.length < 24) return text;
  const last = end.slice(at + 1);
  const before = end.slice(0, at);
  const previous = before.slice(before.lastIndexOf(" ") + 1);
  if (last.length > 10 || last.length + previous.length > 22) return text;
  return `${before}\u00a0${last}${text.slice(end.length)}`;
}

/** "passive (13G)" → "Passive (13G)": the first letter up, the rest as written. */
export function sentenceCase(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}
