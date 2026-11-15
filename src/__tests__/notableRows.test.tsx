import { render, screen } from "@testing-library/react-native";
import { NotableSheen, resetNotableSheen } from "../components/Notable";
import { TradeCard } from "../components/TradeCard";
import type { InsiderTransaction } from "../lib/api";

const trade = (over: Partial<InsiderTransaction> = {}) =>
  ({
    id: "t1",
    company_id: "c1",
    accession_number: "0001-26-000001",
    reporting_owner_name: "HARBOR POINT CAPITAL",
    owner_title: "10% Owner",
    insider_cik: "0001",
    transaction_code: "P",
    transaction_date: "2026-11-12",
    filing_date: "2026-11-13T21:00:00Z",
    shares: 689_000,
    price_per_share: 69.96,
    total_value: 48_200_000,
    shares_owned_after: 9_850_000,
    signal_direction: 1,
    stake_change_pct: 8,
    is_10b5_1: false,
    is_sell_to_cover: false,
    is_option_sale: false,
    price_suspect: false,
    parser_version: 2,
    ...over,
  }) as unknown as InsiderTransaction;

const now = Date.parse("2026-11-14T15:00:00Z");

describe("a rare, large purchase in a list", () => {
  beforeEach(() => resetNotableSheen());

  it("carries the marker and says why to a screen reader", async () => {
    await render(<TradeCard trade={trade()} now={now} onPress={() => {}} />);
    expect(screen.getByTestId("notable-large-buy", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByRole("button").props.accessibilityLabel).toMatch(/Notable: an open-market purchase of \$10 million or more/);
  });

  it("an ordinary purchase and a large sale carry nothing", async () => {
    await render(<TradeCard trade={trade({ total_value: 900_000 })} now={now} onPress={() => {}} />);
    expect(screen.queryByTestId("notable-large-buy", { includeHiddenElements: true })).toBeNull();
    await render(<TradeCard trade={trade({ id: "t2", transaction_code: "S", signal_direction: -1, total_value: 300_000_000 })} now={now} onPress={() => {}} />);
    expect(screen.queryByTestId("notable-large-buy", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId("notable-sheen", { includeHiddenElements: true })).toBeNull();
  });

  it("the entrance plays once per row in a run of the app", async () => {
    const first = await render(<NotableSheen id="trade-x" />);
    expect(screen.getByTestId("notable-sheen", { includeHiddenElements: true })).toBeTruthy();
    await first.unmount();
    await render(<NotableSheen id="trade-x" />);
    expect(screen.queryByTestId("notable-sheen", { includeHiddenElements: true })).toBeNull();
  });
});
