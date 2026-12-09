import { assert, assertEquals } from "jsr:@std/assert@1";
import type { Paragraph } from "../_shared/sectioner.ts";
import { findQuote, normalizeWithMap, paragraphAt } from "../_shared/verify.ts";

const SECTION = [
  "Supply risks could hurt us.",
  "We depend on a small number of suppliers in Asia for the components in our products. A disruption at any of them could delay shipments \u2014 and reduce revenue in the affected quarter.",
  "\f",
  "The Company\u2019s largest customer accounted for 18% of revenue. We expect the customer to remain significant.",
].join("\n");

const find = (quote: string) => findQuote(normalizeWithMap(SECTION), SECTION, quote);

Deno.test("normalizeWithMap folds case, whitespace and typography and keeps offsets", () => {
  const n = normalizeWithMap("  The Company\u2019s\n\n  \u201cbest\u201d \u2014 year\u2026 ");
  assertEquals(n.text, "the company's \"best\" - year...");
  assertEquals(n.origin.length, n.text.length);
  assertEquals(n.origin[0], 2);
  // All three dots of the folded ellipsis point back at the one character.
  assertEquals(n.origin.slice(-3), [32, 32, 32]);
});

Deno.test("findQuote: an exact quote despite straight quotes, case and line breaks", () => {
  const m = find("the company's largest customer accounted for 18% of revenue.");
  assert(m);
  assertEquals(m.how, "exact");
  assertEquals(m.text, "The Company\u2019s largest customer accounted for 18% of revenue.");
  assertEquals(SECTION.slice(m.start, m.end), m.text);
});

Deno.test("findQuote: wrapping quotation marks and ellipses are ignored; a dash may be typed as a hyphen", () => {
  const m = find("\u201cA disruption at any of them could delay shipments - and reduce revenue in the affected quarter...\u201d");
  assert(m);
  // The trailing "..." is dropped together with the sentence's own full stop.
  assertEquals(m.text, "A disruption at any of them could delay shipments \u2014 and reduce revenue in the affected quarter");
});

Deno.test("findQuote: one changed word in a long quote is accepted on its first and last 12 words", () => {
  const m = find(
    "We depend on a small number of suppliers in Asia for the components in our devices. A disruption at any of them could delay shipments - and reduce revenue in the affected quarter.",
  );
  assert(m);
  assertEquals(m.how, "anchors");
  assert(m.text.startsWith("We depend on") && m.text.endsWith("affected quarter."));
});

Deno.test("findQuote: two sentences that are not adjacent keep the longest run that is", () => {
  const m = find(
    "We depend on a small number of suppliers in Asia for the components in our products. We expect the customer to remain significant.",
  );
  assert(m);
  assertEquals(m.how, "sentences");
  assertEquals(m.text, "We depend on a small number of suppliers in Asia for the components in our products.");
});

Deno.test("findQuote: invented text and fragments are rejected", () => {
  assertEquals(find("We depend on a single supplier in Europe for all of our components and have no backup."), null);
  assertEquals(find("suppliers in Asia"), null); // too short to prove anything
  // A real sentence glued to an invented one: the real one alone is too short to count.
  assertEquals(find("Supply risks could hurt us. Our margins will collapse next year as a result of this."), null);
});

Deno.test("paragraphAt finds the paragraph containing an offset", () => {
  const paras: Paragraph[] = [
    { index: 0, text: "a", start: 0, end: 10, page: 1, kind: "body" },
    { index: 1, text: "b", start: 11, end: 30, page: 2, kind: "body" },
  ];
  assertEquals(paragraphAt(paras, 0)?.index, 0);
  assertEquals(paragraphAt(paras, 15)?.page, 2);
  assertEquals(paragraphAt([], 3), null);
});
