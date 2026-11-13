import type { InsiderTransaction } from "../lib/api";
import { phraseText } from "../lib/headline";
import type { FilingReport } from "../lib/reports";
import { filingShareCard, SHARE_CARD, SHARE_SMALL_PRINT, tradeShareCard } from "../lib/shareCard";
import { imageShareVerb } from "../lib/shareImage";

/** The sentence as typed: the app sets non-breaking hyphens and spaces inside names and amounts. */
const plain = (text: string) => text.replace(/\u2011/g, "-").replace(/\u00a0/g, " ");

const NOW = Date.parse("2026-11-13T15:00:00Z");
const ko = { ticker: "KO", company_name: "Coca-Cola Co", logo_url: "https://example.com/ko.png" };

const buy: InsiderTransaction = {
  id: "t1",
  company_id: "c1",
  accession_number: "0001104659-26-106432",
  filing_date: "2026-11-12T09:00:00Z",
  transaction_date: "2026-11-10",
  reporting_owner_name: "HARBOR POINT CAPITAL LP",
  owner_title: "10% Owner",
  transaction_code: "P",
  shares: 690_350,
  price_per_share: 69.82,
  total_value: 48_200_237,
  is_direct: true,
  post_transaction_shares: 9_850_000,
  insider_cik: "0000000009",
  is_10b5_1: false,
  is_sell_to_cover: false,
  is_option_sale: false,
  price_suspect: false,
  parser_version: 3,
  signal_direction: 1,
  stake_change_pct: 7.5,
};

const line = {
  days: ["2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12"],
  closes: [68, 69, 70, 69.5, 69.79],
};

describe("a trade's share card", () => {
  it("leads with the sentence, the figures and the stock's line with the buy marked", () => {
    const card = tradeShareCard(buy, ko, line, NOW);
    expect(card.kind).toBe("trade");
    expect(plain(phraseText(card.headline))).toBe("A 10% owner bought $48.2 million of Coca-Cola.");
    expect(card.headline.filter((p) => p.mark).map((p) => [plain(p.text), p.mark])).toEqual([["$48.2 million", "buy"]]);
    expect(card.eyebrow).toBe("Insider buy · Filed Nov 12");
    expect(card.byline).toBe("Harbor Point Capital LP · bought Nov 10 at $69.82");
    expect(card.figures).toEqual([
      { label: "Amount", value: "+$48.2M", tone: "buy" },
      { label: "Shares", value: "690,350" },
      { label: "Price", value: "$69.82" },
      { label: "Their stake", value: "+8%" },
    ]);
    expect(card.chart).toMatchObject({ markAt: 2, kind: "buy", caption: "10% owner bought", footer: "KO · 5 sessions" });
    expect(card.chart?.since).toBeCloseTo(69.79 / 70 - 1);
    expect(card.source).toBe("From SEC Form 4");
    expect(card.logoUrl).toBe("https://example.com/ko.png");
    expect(card.fileName).toBe("insiderpulse-ko-buy-2026-11-10.png");
  });

  it("keeps the wording of the text share it replaces", () => {
    expect(tradeShareCard(buy, ko, line, NOW).message).toBe(
      "Harbor Point Capital LP (10% owner) bought $48.2M of KO on Nov 10, 2026. Seen on InsiderPulse, from SEC Form 4.",
    );
  });

  it("marks a sale in red and says how much of the stake went", () => {
    const sale = { ...buy, transaction_code: "S", signal_direction: -1, owner_title: "Director", reporting_owner_name: "STAHL ROBERT", stake_change_pct: 13 };
    const card = tradeShareCard(sale, { ticker: "TSLA", company_name: "Tesla Inc" }, line, NOW);
    expect(plain(phraseText(card.headline))).toBe("A director sold $48.2 million of Tesla.");
    expect(card.headline.find((p) => p.mark)?.mark).toBe("sell");
    expect(card.eyebrow).toBe("Insider sale · Filed Nov 12");
    expect(card.figures[0]).toEqual({ label: "Amount", value: "−$48.2M", tone: "sell" });
    expect(card.figures[3]).toEqual({ label: "Their stake", value: "−13%" });
    expect(card.chart?.caption).toBe("Director sold");
    expect(card.logoUrl).toBeNull();
    expect(card.fileName).toBe("insiderpulse-tsla-sale-2026-11-10.png");
  });

  it("says a new position plainly", () => {
    const card = tradeShareCard({ ...buy, stake_change_pct: 9999 }, ko, line, NOW);
    expect(card.figures[3]).toEqual({ label: "Their stake", value: "New" });
  });

  it("does not dress a routine filing as a buy or a sale, and draws no chart for it", () => {
    const tax = { ...buy, transaction_code: "S", signal_direction: 0, is_sell_to_cover: true, owner_title: "Chief Financial Officer" };
    const card = tradeShareCard(tax, ko, line, NOW);
    expect(plain(phraseText(card.headline))).toBe("At Coca-Cola, the CFO sold $48.2M to cover taxes.");
    expect(card.headline.some((p) => p.mark)).toBe(false);
    expect(card.eyebrow).toBe("Tax sale · Filed Nov 12");
    expect(card.figures[0]).toEqual({ label: "Amount", value: "$48.2M", tone: undefined });
    expect(card.chart).toBeNull();
  });

  it("goes without a chart when there are no prices", () => {
    expect(tradeShareCard(buy, ko, undefined, NOW).chart).toBeNull();
    expect(tradeShareCard(buy, ko, { days: ["2026-11-12"], closes: [70] }, NOW).chart).toBeNull();
  });
});

const report = {
  id: "r1",
  company_id: "c2",
  filing: { id: "f1", accession_number: "a", form: "10-Q", fiscal_year: 2026, fiscal_period: "Q3", period_end: "2026-09-30", filed_at: "2026-11-11T12:00:00Z", url: "https://sec.gov/x" },
  report_score: null,
  score_label: null,
  score_components: [],
  prior: null,
  summary: null,
  outlook: null,
  risk_factors_unchanged: false,
  risk_similarity: null,
  risk_changed_share: null,
  counts: { new_risks: 2, changed_risks: 1, removed_risks: 1, unchanged_risks: 20, positives: 2 },
  items: [
    { id: "i1", kind: "risk", change: "changed", severity: "high", category: "x", title: "Reworded", why_it_matters: null, quote: "A reworded passage.", section: "risk_factors", page: 12 },
    { id: "i2", kind: "risk", change: "new", severity: "medium", category: "x", title: "EV credit", why_it_matters: null, quote: "The expiration of the federal electric vehicle tax credit may reduce demand.", section: "risk_factors", page: 52 },
    { id: "i3", kind: "positive", change: "new", severity: null, category: "x", title: "Good", why_it_matters: null, quote: "Deliveries grew.", section: "mdna", page: 30 },
  ],
  metrics: [
    { metric: "revenue", value: 28.1e9, unit: "USD", period_start: null, period_end: "2026-09-30", prior_value: null, prior_period_end: null, yoy_value: 25.2e9, yoy_period_end: "2025-09-30" },
    { metric: "net_income", value: 1.4e9, unit: "USD", period_start: null, period_end: "2026-09-30", prior_value: null, prior_period_end: null, yoy_value: 2.2e9, yoy_period_end: "2025-09-30" },
    { metric: "eps", value: 0.5, unit: "USD/shares", period_start: null, period_end: "2026-09-30", prior_value: null, prior_period_end: null, yoy_value: null, yoy_period_end: null },
  ],
  created_at: "2026-11-11T13:00:00Z",
} as FilingReport;

describe("a filing's share card", () => {
  const tsla = { ticker: "TSLA", company_name: "Tesla Inc", logo_url: null };

  it("leads with the sentence from the report's counts and quotes the newest risk word for word", () => {
    const card = filingShareCard(report, tsla, NOW);
    expect(card.kind).toBe("filing");
    expect(plain(phraseText(card.headline))).toBe("Tesla added 2 new risks while revenue grew 11.5%.");
    expect(card.eyebrow).toBe("TSLA · 10-Q · Q3 2026 · Filed Nov 11");
    expect(card.quote).toEqual({ label: "New risk", text: "The expiration of the federal electric vehicle tax credit may reduce demand.", source: "Tesla 10-Q, page 52" });
    expect(card.figures).toEqual([
      { label: "Revenue", value: "$28.1B", note: "+11.5%", noteTone: "buy" },
      { label: "Net income", value: "$1.4B", note: "−36.4%", noteTone: "sell" },
      { label: "New risks", value: "2", tone: "risk" },
      { label: "Dropped", value: "1" },
    ]);
    expect(card.chart).toBeNull();
    expect(card.source).toBe("From the company's 10-Q");
    expect(plain(card.message)).toBe("Tesla added 2 new risks while revenue grew 11.5%. 10-Q for Q3 2026, filed Nov 11, 2026. Seen on InsiderPulse, from the SEC filing.");
    expect(card.fileName).toBe("insiderpulse-tsla-10-q-2026-11-11.png");
  });

  it("counts no new risks when the section was unchanged, and goes without a quote when none was checked", () => {
    const card = filingShareCard({ ...report, risk_factors_unchanged: true, items: [] }, tsla, NOW);
    expect(card.figures[2]).toEqual({ label: "New risks", value: "0", tone: undefined });
    expect(card.quote).toBeNull();
    expect(plain(phraseText(card.headline))).toBe("Tesla's revenue grew 11.5% and it added no new risks.");
  });
});

it("is sized for social and never claims to be advice", () => {
  expect(SHARE_CARD).toEqual({ width: 1080, height: 1350 });
  expect(SHARE_SMALL_PRINT).toBe("Not investment advice.");
});

it("names the image button for what it will do", () => {
  expect(imageShareVerb("ios")).toBe("Share image");
  expect(imageShareVerb("android")).toBe("Share image");
  expect(imageShareVerb("web", false)).toBe("Save image");
  expect(imageShareVerb("web", true)).toBe("Share image");
});
