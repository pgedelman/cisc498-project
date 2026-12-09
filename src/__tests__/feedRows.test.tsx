import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { FilingRow } from "../components/FilingLead";
import { StakeRow } from "../components/StakeRow";
import { TradeCard } from "../components/TradeCard";
import type { InsiderTransaction } from "../lib/api";
import type { Stake } from "../lib/stakes";
import { colors } from "../theme";

const trade = {
  id: "t1",
  company_id: "c1",
  accession_number: "0001104659-26-106432",
  filing_date: "2026-09-28T09:00:00Z",
  transaction_date: "2026-09-26",
  reporting_owner_name: "DOE JANE",
  owner_title: "Chief Executive Officer, Director",
  transaction_code: "S",
  shares: 10000,
  price_per_share: 33,
  total_value: 330_000,
  is_direct: true,
  post_transaction_shares: 50000,
  insider_cik: "0000000009",
  is_10b5_1: false,
  is_sell_to_cover: false,
  is_option_sale: false,
  price_suspect: false,
  parser_version: 3,
  signal_direction: -1,
  stake_change_pct: -10,
} as unknown as InsiderTransaction;

const pkg = { id: "c1", ticker: "PKG", company_name: "Packaging Corp of America", cik: "0000000001", logo_url: null };
const NOW = Date.parse("2026-09-28T12:00:00Z");

/** The size of the type a piece of text is drawn in. */
const sizeOf = (el: { props: Record<string, unknown> }) => (StyleSheet.flatten(el.props.style as never) as { fontSize?: number }).fontSize;

describe("a live trade in two lines", () => {
  it("says who, what and how much: the ticker and the verb, the amount, then the person and their stake", async () => {
    await render(<TradeCard trade={trade} company={pkg} now={NOW} feed onPress={jest.fn()} onOpenInsider={jest.fn()} />);
    const title = screen.getByText("PKG · CEO sold");
    expect(sizeOf(title)).toBe(15);
    // One line, cut rather than wrapped.
    expect(title.props.numberOfLines).toBe(1);
    expect(screen.getByText("−$330K")).toBeTruthy();
    // The name is its own link on the small second line; the stake follows it without repeating "sold".
    expect(sizeOf(screen.getByText("Jane Doe"))).toBe(12);
    const stake = screen.getByText(/% of stake$/);
    expect(stake.props.children).not.toMatch(/sold/i);
    expect(stake.props.numberOfLines).toBe(1);
    // No chart, no company name, no dot: three things only.
    expect(screen.queryByTestId("row-chart", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText(/Packaging/)).toBeNull();
    expect(screen.queryByTestId("rare-edge", { includeHiddenElements: true })).toBeNull();
  });

  it("still takes the old chart prop as the feed row, drawing no chart", async () => {
    await render(<TradeCard trade={trade} company={pkg} now={NOW} chart={null} />);
    expect(screen.getByText("PKG · CEO sold")).toBeTruthy();
    expect(screen.queryByTestId("row-chart", { includeHiddenElements: true })).toBeNull();
  });

  it("marks a rare trade with one plain grey word on the second line", async () => {
    const big = { ...trade, transaction_code: "P", total_value: 12_000_000, signal_direction: 1, stake_change_pct: 40 } as unknown as InsiderTransaction;
    await render(<TradeCard trade={big} company={pkg} now={NOW} feed />);
    const word = screen.getByText("Rare", { includeHiddenElements: true });
    expect(StyleSheet.flatten(word.props.style)).toMatchObject({ color: colors.textMuted });
    expect(screen.getByText("+$12.0M")).toBeTruthy();
    expect(screen.getByLabelText(/Rare: an open-market purchase of \$10 million or more/)).toBeTruthy();
  });
});

describe("a stake in two lines", () => {
  it("names the kind of holder in words and keeps the form codes for a screen reader", async () => {
    const stake = {
      id: "s1",
      accession_number: "0000902664-26-001872",
      schedule: "13D",
      is_amendment: true,
      filer_name: "Elliott Investment Management L.P.",
      percent_of_class: 9.1,
      filed_date: "2026-09-22",
      subject_name: "SOUTHWEST AIRLINES CO",
      company: { id: "c2", ticker: "LUV", company_name: "Southwest Airlines", cik: "0000092380", logo_url: null },
    } as unknown as Stake;
    await render(<StakeRow stake={stake} today="2026-09-24" onPress={jest.fn()} />);
    expect(screen.getByText("LUV · Elliott Investment Management")).toBeTruthy();
    expect(screen.getByText("9.1%")).toBeTruthy();
    expect(screen.getByText(/^Activist · amended · /)).toBeTruthy();
    // "Activist" is a word, not a colour.
    expect(StyleSheet.flatten(screen.getByText("Activist").props.style)?.color).toBeUndefined();
    // The sentence is the row's spoken label.
    expect(screen.getByLabelText(/^Elliott Investment Management now holds 9\.1% of LUV\. Activist, Schedule 13D amendment, filed/)).toBeTruthy();
  });
});

describe("a filing in two lines", () => {
  it("leads with the ticker, its verdict in grey and the change, then form · day · its facts, only revenue coloured", async () => {
    const row = {
      report_id: "r1",
      company_id: "c1",
      ticker: "INTC",
      company_name: "Intel Corporation",
      form: "10-K",
      fiscal_year: 2025,
      fiscal_period: "FY",
      filed_at: "2026-01-30T21:05:00Z",
      report_score: 50,
      score_label: "Weak" as const,
      prior_score: 44,
      new_risks: 2,
      removed_risks: 1,
      logo_url: null,
      biggest_change: "Intel may pause its next chip process",
      revenue_yoy: -0.005,
    };
    await render(<FilingRow row={row} onPress={jest.fn()} />);
    expect(StyleSheet.flatten(screen.getByTestId("filing-verdict").props.style)).toMatchObject({ color: colors.textMuted });
    expect(screen.getByText(/^INTC · More risk · Intel may pause its next chip process$/)).toBeTruthy();
    expect(screen.getByText(/^10-K · .+ · Revenue −0\.5% · 2 new risks · 1 dropped$/)).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByText("−0.5%").props.style)).toMatchObject({ color: colors.sell });
    expect(StyleSheet.flatten(screen.getByText("2 new risks").props.style)?.color).toBeUndefined();
    expect(screen.getByTestId("report-row-INTC").props.accessibilityLabel).toMatch(/^INTC 10-K · FY 2025 report\. More risk: 2 new risks, 1 dropped\./);
  });
});
