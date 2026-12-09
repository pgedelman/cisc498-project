import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react-native";
import { LiveFigures } from "../components/LiveFigures";
import { LivePricesProvider } from "../hooks/useLivePrices";

const mockSubscribe = jest.fn();
const mockQuote = jest.fn();
jest.mock("../config/env", () => ({ ...jest.requireActual("../config/env"), hasFinnhubKey: true }));
jest.mock("../lib/finnhub", () => ({
  ...jest.requireActual("../lib/finnhub"),
  finnhubSocket: { subscribe: (...args: unknown[]) => mockSubscribe(...args) },
  fetchQuote: (ticker: string) => mockQuote(ticker),
}));

type Listener = (t: { price: number; timestamp: number }) => void;
const rolls = () => screen.queryAllByTestId("tick-roll", { includeHiddenElements: true });

/** Lets the mocked quotes resolve and reach the screen. */
const quotesIn = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(50);
  });

describe("a live list of rows", () => {
  let listeners: Record<string, Listener>;
  let renders: number;
  const Row = ({ ticker, closes }: { ticker: string; closes: number[] }) => {
    renders += 1;
    return <LiveFigures ticker={ticker} closes={closes} />;
  };
  const closes = { KO: [70, 71], NVDA: [188, 190] };
  const list = (active: boolean) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    return (
      <QueryClientProvider client={client}>
        <LivePricesProvider tickers={["KO", "NVDA"]} active={active}>
          <Row ticker="KO" closes={closes.KO} />
          <Row ticker="NVDA" closes={closes.NVDA} />
        </LivePricesProvider>
      </QueryClientProvider>
    );
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-11-12T15:00:00Z"));
    listeners = {};
    renders = 0;
    mockSubscribe.mockReset().mockImplementation((ticker: string, listener: Listener) => {
      listeners[ticker] = listener;
      return () => {};
    });
    mockQuote.mockReset().mockImplementation(async (ticker: string) =>
      ticker === "KO" ? { current: 71.4, previousClose: 70, timestamp: null } : { current: 192, previousClose: 190, timestamp: null },
    );
  });
  afterEach(() => jest.useRealTimers());

  it("shows stored closes, takes the quote without ticking, then ticks on a streamed trade", async () => {
    await render(list(true));
    await quotesIn();
    // The quote replaced the stored close silently: that is the number arriving, not a move.
    expect(screen.getByText("$71.40")).toBeTruthy();
    expect(screen.getByText("+2.00%")).toBeTruthy();
    expect(rolls()).toHaveLength(0);

    await act(async () => {
      listeners.KO({ price: 71.47, timestamp: Date.now() });
      listeners.KO({ price: 71.49, timestamp: Date.now() });
    });
    // Trades wait for the two-second batch.
    expect(screen.getByText("$71.40")).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(screen.getByText("$71.49")).toBeTruthy();
    // The move is measured against the previous close, and changes with the price.
    expect(screen.getByText("+2.13%")).toBeTruthy();
    // "$71.40" to "$71.49" rolls one digit; "+2.00%" to "+2.13%" rolls two.
    expect(rolls()).toHaveLength(3);
    // The other row's numbers did not move.
    expect(screen.getByText("$192.00")).toBeTruthy();
  });

  it("redraws the figures only: the rows around them do not render again on a tick", async () => {
    await render(list(true));
    await quotesIn();
    const before = renders;
    await act(async () => {
      listeners.NVDA({ price: 192.5, timestamp: Date.now() });
      jest.advanceTimersByTime(2000);
    });
    expect(screen.getByText("$192.50")).toBeTruthy();
    expect(renders).toBe(before);
  });

  it("subscribes to nothing while the screen is not in front", async () => {
    await render(list(false));
    expect(mockSubscribe).not.toHaveBeenCalled();
  });

  it("ignores a streamed trade that has gone stale", async () => {
    await render(list(true));
    await quotesIn();
    await act(async () => {
      listeners.KO({ price: 75, timestamp: Date.now() - 16 * 60_000 });
      jest.advanceTimersByTime(2000);
    });
    expect(screen.getByText("$71.40")).toBeTruthy();
  });
});
