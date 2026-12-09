/**
 * Search by insider name, on real rows recorded from the backend (fixtures/insiderSearch.json:
 * the app's own query for each search, Nov 19 2026).
 */
import { fireEvent, render } from "@testing-library/react-native";
import fixture from "./fixtures/insiderSearch.json";
import { groupInsiderHits, type InsiderSearchRow, insiderSearchWords, matchRank } from "../lib/insiderSearch";

const rows = (k: keyof typeof fixture) => fixture[k] as unknown as InsiderSearchRow[];

describe("the words of a search", () => {
  it("takes any order and case, and waits for a word long enough to narrow it down", () => {
    expect(insiderSearchWords("Ryan Cohen")).toEqual(["ryan", "cohen"]);
    expect(insiderSearchWords("  BUFFETT ")).toEqual(["buffett"]);
    expect(insiderSearchWords("ry")).toEqual([]);
    expect(insiderSearchWords("ry coh")).toEqual(["ry", "coh"]);
    // Characters that mean something to the database are dropped.
    expect(insiderSearchWords("cohen,(ryan)*")).toEqual(["cohen", "ryan"]);
    expect(insiderSearchWords("O'Brien")).toEqual(["o'brien"]);
  });

  it("ranks whole words over the start of a word over anywhere", () => {
    expect(matchRank("COHEN RYAN", ["ryan", "cohen"])).toBe(0);
    expect(matchRank("COHEN RYAN", ["ry", "coh"])).toBe(1);
    expect(matchRank("Levy Susan Cohen", ["cohen"])).toBe(0);
    expect(matchRank("COHENSON MARK", ["cohen"])).toBe(1);
    expect(matchRank("MCCOHEN MARK", ["cohen"])).toBe(2);
    expect(matchRank("COHEN RYAN", ["cohen", "smith"])).toBeNull();
  });
});

describe("one result per person", () => {
  it("finds Ryan Cohen typed given name first, with his role, company and latest buy", () => {
    const [hit, ...rest] = groupInsiderHits(rows("ryan cohen"), ["ryan", "cohen"]);
    expect(rest).toEqual([]);
    expect(hit).toMatchObject({ name: "Ryan Cohen", ref: { cik: "0001767470", name: "Cohen Ryan" }, role: "CEO", company: { ticker: "GME" }, rank: 0, filings: 5 });
    expect(hit.lastTrade).toEqual({ direction: 1, value: 22774727.85147, day: "2026-10-13", ticker: "GME" });
  });

  it("finds Buffett and Sternlicht by surname alone; one person across two companies is one result", () => {
    const [buffett] = groupInsiderHits(rows("buffett"), ["buffett"]);
    expect(buffett).toMatchObject({ name: "Warren E Buffett", company: { ticker: "BRK-B" }, lastTrade: null });
    const sternlicht = groupInsiderHits(rows("sternlicht"), ["sternlicht"]);
    expect(sternlicht).toHaveLength(1);
    expect(sternlicht[0]).toMatchObject({ name: "Barry S Sternlicht", otherCompanies: 1, filings: 8 });
    // His newest open-market trade, even when his newest filings are routine.
    expect(sternlicht[0].lastTrade?.direction).toBe(1);
    expect(sternlicht[0].lastTrade?.ticker).toBe("STWD");
  });

  it("puts a surname that is a whole word first, then the most recent filer", () => {
    const hits = groupInsiderHits(rows("cohen"), ["cohen"]);
    const keys = hits.map((h) => h.ref.cik);
    expect(new Set(keys).size).toBe(keys.length);
    expect(hits.every((h) => h.rank === 0)).toBe(true);
    for (let i = 1; i < hits.length; i++) expect(hits[i - 1].latestFiled >= hits[i].latestFiled).toBe(true);
    expect(hits.length).toBeGreaterThanOrEqual(6);
  });
});

// --- In the header's search ------------------------------------------------------------------------
jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
const mockHits = groupInsiderHits(rows("ryan cohen"), ["ryan", "cohen"]);
jest.mock("../hooks/useInsider", () => ({ useInsiderSearch: () => ({ data: mockHits, isFetching: false }) }));
jest.mock("../hooks/useCongress", () => ({ useCongressSearch: () => ({ data: [], isFetching: false }) }));
jest.mock("../hooks/useFunds", () => ({ useFundSearch: () => ({ data: [], isFetching: false }) }));
jest.mock("../hooks/useDiscover", () => ({ useRecentSearches: () => ({ recents: [], remember: jest.fn(), clear: jest.fn() }) }));
jest.mock("../hooks/useWatchlist", () => ({ useWatchlist: () => ({ data: [] }), useAddToWatchlist: () => ({ mutateAsync: jest.fn(), isPending: false }) }));
jest.mock("@tanstack/react-query", () => ({
  ...jest.requireActual("@tanstack/react-query"),
  useQuery: () => ({ data: [], isFetching: false, isPending: false }),
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));

it("lists insiders under the companies, and opens the profile", async () => {
  const { TickerSearchModal } = require("../components/TickerSearchModal");
  const onOpenInsider = jest.fn();
  const view = await render(<TickerSearchModal visible onClose={() => {}} onOpen={() => {}} onOpenInsider={onOpenInsider} />);
  await fireEvent.changeText(view.getByLabelText(/Search by ticker, company, insider/), "Ryan Cohen");
  const row = await view.findByLabelText(/^Open Ryan Cohen, CEO at GameStop Corp\.; bought \$22\.8M of GME/, {}, { timeout: 3000 });
  expect(view.getByText("Insiders")).toBeTruthy();
  await fireEvent.press(row);
  expect(onOpenInsider).toHaveBeenCalledWith({ cik: "0001767470", name: "Cohen Ryan" });
  view.unmount();
});
