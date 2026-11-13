/**
 * Turns a trade into a sentence. Home's story of the day and the Insiders
 * list read as headlines ("A 10% owner just put $48.2 million into
 * Coca-Cola.", "Tesla director sells"), so the words are built here.
 */

const LEGAL_SUFFIX = /[,\s]+(incorporated|inc|corporation|corp|company|co|ltd|limited|plc|llc|llp|n\.?v|s\.?a|lp|gp|trust)\.?$/i;

/** "Coca-Cola Co" → "Coca-Cola"; "CATERPILLAR INC" → "Caterpillar"; "JPMorgan Chase & Co" → "JPMorgan Chase". */
export function shortCompany(name: string | null | undefined, ticker?: string | null): string {
  let out = (name ?? "").trim();
  if (!out) return ticker ?? "the company";
  for (let i = 0; i < 2; i++) out = out.replace(LEGAL_SUFFIX, "").replace(/\s*&$/, "").trim();
  if (out.length > 3 && out === out.toUpperCase()) {
    out = out.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, gap: string, c: string) => gap + c.toUpperCase());
  }
  return out || (ticker ?? "the company");
}

/** A person as written, or a fund without its legal tail: "Harbor Point Capital LP" → "Harbor Point Capital". */
export function shortOwner(name: string): string {
  return /\b(LP|LLC|LLP|GP|Inc|Corp|Ltd|Trust)\.?$/i.test(name) ? shortCompany(name) : name;
}

/** Keeps a name on one line in a headline: "Coca-Cola" never breaks at its hyphen. */
const unbreakable = (text: string) => text.replace(/-/g, "\u2011");

/** $48,200,000 → "$48.2 million"; $2,000,000,000 → "$2 billion"; $830,400 → "$830,000". */
export function spelledAmount(value: number): string {
  const abs = Math.abs(value);
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, "");
  if (abs >= 1e9) return `$${trim(abs / 1e9)}\u00A0billion`;
  if (abs >= 1e6) return `$${trim(abs / 1e6)}\u00A0million`;
  if (abs >= 1e3) return `$${(Math.round(abs / 1e3) * 1e3).toLocaleString("en-US")}`;
  return `$${Math.round(abs).toLocaleString("en-US")}`;
}

const UNIQUE_ROLE = /^(CEO|CFO|COO|CTO|President|Chairman|Chair|General Counsel|Chief .+)$/i;

function roleWords(role: string): string {
  // Keep initialisms ("CEO") as written; lower-case the rest ("Director" → "director").
  return /^[A-Z0-9%]{2,4}$/.test(role) ? role : role.replace(/\b[A-Z][a-z]/g, (m) => m.toLowerCase());
}

/** "The CEO", "A director", "A 10% owner", "An officer", "An insider". */
export function roleSubject(role: string | null): string {
  if (!role) return "An insider";
  const words = roleWords(role);
  if (UNIQUE_ROLE.test(role)) return `The ${words}`;
  return `${/^[aeio]/i.test(words) ? "An" : "A"} ${words}`;
}

/** The story of a big purchase in three parts, so the amount can be marked: before, amount, after. */
export function buyHeadline(input: { role: string | null; value: number; company: string; recent: boolean }): [string, string, string] {
  return [`${roleSubject(input.role)} ${input.recent ? "just put" : "put"} `, spelledAmount(input.value), ` into ${unbreakable(input.company)}.`];
}

/** A list row as a headline: "Caterpillar director buys", "Pfizer's CEO sells", "Tesla director: stock award". */
export function tradeHeadline(input: { company: string; role: string | null; kind: string; action: string }): string {
  const who = input.role
    ? UNIQUE_ROLE.test(input.role) || /owner/i.test(input.role)
      ? `${input.company}'s ${roleWords(input.role)}`
      : `${input.company} ${roleWords(input.role)}`
    : `${input.company} insider`;
  if (input.kind === "buy") return `${who} buys`;
  if (input.kind === "sell") return `${who} sells`;
  return `${who}: ${input.action.charAt(0).toLowerCase()}${input.action.slice(1)}`;
}

/** "+51% stake" → "stake up 51%"; "Sold 13% of stake" → "sold 13% of stake"; "New position" → "new position". */
export function stakePhrase(note: string | null): string | null {
  if (!note) return null;
  const up = /^\+(.+)% stake$/.exec(note);
  if (up) return `stake up ${up[1]}%`;
  return note.charAt(0).toLowerCase() + note.slice(1);
}
