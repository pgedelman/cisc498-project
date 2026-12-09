/**
 * One row = three things: who, what, how much. These pin the row rules of
 * DESIGN.md (Rows): one first line with the amount at the right, one small
 * muted second line, one colour per row, and nothing said twice.
 */
import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { ClusterRow } from "../components/ClusterRow";
import { recordPhrase } from "../components/EarningsRow";
import { NotableTag } from "../components/Notable";
import { SectionHeader } from "../components/ui";
import type { FeedItem } from "../lib/api";
import type { TradeCluster } from "../lib/clusters";
import { trackRecord } from "../lib/earningsInsight";
import { rowStake, tradeAction } from "../lib/headline";
import { blockGap, colors, rowPad, sectionGap } from "../theme";

const stwd = { id: "c9", ticker: "STWD", company_name: "Starwood Property Trust Inc", cik: "0000000009", logo_url: null };
const NOW = Date.parse("2026-09-28T12:00:00Z");

const buy = (id: string, name: string, title: string, value: number, day: string) =>
  ({
    id,
    company_id: "c9",
    accession_number: `acc-${id}`,
    filing_date: "2026-09-28T09:00:00Z",
    transaction_date: day,
    reporting_owner_name: name,
    owner_title: title,
    transaction_code: "P",
    shares: 1000,
    price_per_share: value / 1000,
    total_value: value,
    is_direct: true,
    post_transaction_shares: 10000,
    insider_cik: `cik-${id}`,
    is_10b5_1: false,
    is_sell_to_cover: false,
    is_option_sale: false,
    price_suspect: false,
    parser_version: 3,
    signal_direction: 1,
    stake_change_pct: 10,
    company: stwd,
    relatedFilers: 0,
  }) as unknown as FeedItem & { relatedFilers: number };

const cluster = (items: (FeedItem & { relatedFilers: number })[]): TradeCluster<FeedItem & { relatedFilers: number }> => ({
  type: "cluster",
  id: "cl-1",
  kind: "buy",
  items,
  people: new Set(items.map((i) => i.reporting_owner_name)).size,
  total: items.reduce((s, i) => s + i.total_value, 0),
  filing_date: items[0].filing_date,
  firstDay: "2026-09-24",
  lastDay: "2026-09-25",
});

describe("the spacing tokens", () => {
  it("are 40 between sections, 16 inside one and 14 above and below a row's text", () => {
    expect(sectionGap).toBe(40);
    expect(blockGap).toBe(16);
    expect(rowPad).toBe(14);
  });
});

describe("a section heading", () => {
  it("can stand on space alone, with no rule across the page", async () => {
    const view = await render(<SectionHeader title="Watchlist" rule={false} />);
    const ruled = await render(<SectionHeader title="Watchlist" rule />);
    expect(JSON.stringify(view.toJSON()).length).toBeLessThan(JSON.stringify(ruled.toJSON()).length);
  });
});

describe("a row's words", () => {
  it("say who and what after the ticker, without the company's name", () => {
    expect(tradeAction({ role: "CEO", kind: "sell", action: "Sold" })).toBe("CEO sold");
    expect(tradeAction({ role: "Director", kind: "buy", action: "Bought" })).toBe("Director bought");
    expect(tradeAction({ role: "10% Owner", kind: "buy", action: "Bought" })).toBe("10% owner bought");
    expect(tradeAction({ role: null, kind: "award", action: "Stock award" })).toBe("Insider got a stock award");
  });

  it("say the stake without repeating the verb on the first line", () => {
    expect(rowStake("Sold 0.3% of stake")).toBe("0.3% of stake");
    expect(rowStake("+51% stake")).toBe("stake up 51%");
    expect(rowStake(null)).toBeNull();
  });

  it("say an earnings record as one short phrase", () => {
    const record = trackRecord([
      { fiscal_year: 2025, fiscal_quarter: 4, eps_actual: 1.2, eps_estimate: 1 },
      { fiscal_year: 2026, fiscal_quarter: 1, eps_actual: 0.8, eps_estimate: 1 },
      { fiscal_year: 2026, fiscal_quarter: 2, eps_actual: 1.2, eps_estimate: 1 },
      { fiscal_year: 2026, fiscal_quarter: 3, eps_actual: 0.8, eps_estimate: 1 },
    ]);
    expect(recordPhrase(record)).toBe("Beat 2 of last 4");
    expect(recordPhrase(null)).toBeNull();
  });
});

describe("the rare marker", () => {
  it("is a plain grey word, never brass", async () => {
    await render(<NotableTag notable={{ kind: "large-buy", tag: "Rare: $10M+ buy", reason: "Rare" }} inline />);
    const word = screen.getByText("Rare", { includeHiddenElements: true });
    expect(StyleSheet.flatten(word.props.style)).toMatchObject({ color: colors.textMuted });
    expect(screen.queryByTestId("notable-diamond", { includeHiddenElements: true })).toBeNull();
  });
});

describe("a cluster row", () => {
  const items = [buy("a", "BARRY STUART", "Chief Executive Officer", 15_000_000, "2026-09-25"), buy("b", "DOE JANE", "Director", 1_700_000, "2026-09-24")];

  it("says the ticker, how many insiders bought and the total, then who they are", async () => {
    const onToggle = jest.fn();
    const view = await render(<ClusterRow cluster={cluster(items)} now={NOW} open={false} onToggle={onToggle} onOpenTrade={jest.fn()} freshIds={new Set()} />);
    expect(screen.getByText("STWD · 2 insiders bought")).toBeTruthy();
    expect(screen.getByText("+$16.7M")).toBeTruthy();
    expect(screen.getByText("CEO and director")).toBeTruthy();
    // The count is in the words: no badge on the logo, no chart, no company name.
    expect(screen.queryByText("2")).toBeNull();
    expect(screen.queryByTestId("row-chart", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText(/Starwood/)).toBeNull();
    // A $10M+ buy among them makes it rare: one grey word on the second line.
    expect(screen.getByText("Rare", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId("cluster-STWD").props.accessibilityLabel).toMatch(/2 trades/);

    await fireEvent.press(screen.getByTestId("cluster-STWD"));
    expect(onToggle).toHaveBeenCalledWith("cl-1");
    // Opened, it says what the row left out (how many trades, over which days) above each trade.
    await view.rerender(<ClusterRow cluster={cluster(items)} now={NOW} open onToggle={onToggle} onOpenTrade={jest.fn()} freshIds={new Set()} />);
    expect(screen.getByTestId("cluster-span").props.children).toBeTruthy();
    expect(screen.getByText(/^2 trades · .+ to .+$/)).toBeTruthy();
    expect(screen.getByText("STWD · CEO bought")).toBeTruthy();
    expect(screen.getByText("STWD · Director bought")).toBeTruthy();
  });

  it("colours only its amount", async () => {
    await render(<ClusterRow cluster={cluster(items)} now={NOW} open={false} onToggle={jest.fn()} onOpenTrade={jest.fn()} freshIds={new Set()} />);
    expect(StyleSheet.flatten(screen.getByText("+$16.7M").props.style)).toMatchObject({ color: colors.buy });
    for (const text of ["STWD · 2 insiders bought", "CEO and director"]) {
      const color = (StyleSheet.flatten(screen.getByText(text).props.style) as { color?: string }).color;
      expect([colors.buy, colors.sell, colors.accent]).not.toContain(color);
    }
  });
});
