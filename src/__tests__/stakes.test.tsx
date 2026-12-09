/**
 * 5% stakes in the app: the words, a company's holders, the Stakes view, a stake's page. The filings
 * are real (fixtures/stakes), read by the same parser the backend runs.
 */
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Linking } from "react-native";
import { parseStakeSubmission } from "../../supabase/functions/_shared/schedule13";
import { ApiError } from "../lib/errors";
import { currentHolders, filerName, purposeExcerpt, type Stake, stakeFigure, stakeHeadline, stakesNotSwitchedOn } from "../lib/stakes";
import { toStake } from "../lib/stakesApi";

// Jest runs in Node; the app's type settings do not include Node's own types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const require: (id: string) => any;
const fs = require("fs");
const LUV = { id: "luv", ticker: "LUV", company_name: "Southwest Airlines Co.", cik: "0000092380", logo_url: null };
/** A real filing as the app reads it from the table. */
function stake(file: string, accession: string, form: string, company: typeof LUV | null = LUV, id = accession): Stake {
  const r = parseStakeSubmission(fs.readFileSync(`src/__tests__/fixtures/stakes/${file}`, "utf8"), { accession, form, filedDate: "2026-01-01", folderCik: "0000092380" })!;
  return toStake({ ...r, id, company_id: company?.id ?? null, company } as never);
}
const elliott2026 = stake("xml-13da-southwest-elliott.txt", "0000902664-26-001872", "SCHEDULE 13D/A");
const elliott2024 = stake("legacy-sc13da-southwest-elliott.txt", "0000902664-24-005965", "SC 13D/A");
const futurefuel = stake("xml-13d-futurefuel.txt", "0001493152-26-052855", "SCHEDULE 13D", { ...LUV, id: "ff", ticker: "FF", company_name: "FutureFuel Corp." });
const tang = stake("xml-13g-ardelyx-tang.txt", "0001214659-26-014519", "SCHEDULE 13G", { ...LUV, id: "ardx", ticker: "ARDX", company_name: "Ardelyx, Inc." });

describe("the words", () => {
  it("names filers as people read them", () => {
    expect(filerName("Elliott Investment Management L.P.")).toBe("Elliott Investment Management");
    expect(filerName("TANG CAPITAL MANAGEMENT, LLC")).toBe("Tang Capital Management");
    expect(filerName("BUFFETT WARREN E")).toBe("Warren E Buffett");
    expect(filerName("Warren E. Buffett")).toBe("Warren E. Buffett");
    expect(filerName("222 Capital, U/I dated March 25, 2003")).toBe("222 Capital");
    expect(filerName("LEBEAU JUSTIN MICHAEL")).toBe("Justin Michael Lebeau");
    expect(filerName("")).toBe("A filer");
  });

  it("says a first stake, a change, and a fall below 5%", () => {
    expect(stakeHeadline(futurefuel)).toBe("222 Capital took a 9.7% stake in FF");
    expect(stakeHeadline(tang)).toBe("Tang Capital Management took a 5.7% stake in ARDX");
    expect(stakeHeadline(elliott2024)).toBe("Elliott Investment Management now holds 10.2% of LUV");
    expect(stakeHeadline(elliott2026)).toBe("Elliott Investment Management is now below 5% of LUV (4.9%)");
    expect(stakeHeadline({ ...tang, percent_of_class: null })).toBe("Tang Capital Management reported a stake of 5% or more in ARDX");
  });

  it("never leaves a stake as a bare 0% or a gap", () => {
    // The figure as filed, and whether it is under the line.
    expect(stakeFigure(futurefuel)).toEqual({ kind: "percent", text: "9.7%", below: false });
    expect(stakeFigure(elliott2026)).toEqual({ kind: "percent", text: "4.9%", below: true });
    // An amendment that reports nothing left: the holder is out, said in a word and a sentence.
    const gone = { ...elliott2026, percent_of_class: 0, shares: 0 };
    expect(stakeFigure(gone)).toEqual({ kind: "exited", text: "Exited" });
    expect(stakeFigure({ ...gone, shares: null })).toEqual({ kind: "exited", text: "Exited" });
    expect(stakeHeadline(gone)).toBe("Elliott Investment Management no longer holds any LUV shares");
    // 0% with shares still listed only says it is under the line; so does a caller that has no share count.
    expect(stakeFigure({ ...gone, shares: 2500 })).toEqual({ kind: "below", text: "Below 5%" });
    expect(stakeHeadline({ ...gone, shares: 2500 })).toBe("Elliott Investment Management is now below 5% of LUV");
    expect(stakeHeadline({ filer_name: gone.filer_name, is_amendment: true, percent_of_class: 0, company: gone.company, subject_name: gone.subject_name })).toBe(
      "Elliott Investment Management is now below 5% of LUV",
    );
    // A filing the app could not read a figure from.
    expect(stakeFigure({ ...tang, percent_of_class: null })).toEqual({ kind: "unknown", text: "No figure" });
  });

  it("keeps a company's current holders: each filer's latest filing, at 5% or more", () => {
    // Elliott's latest filing about Southwest says 4.9%: no longer a 5% holder.
    expect(currentHolders([elliott2024, elliott2026])).toEqual([]);
    expect(currentHolders([elliott2024]).map((s) => s.percent_of_class)).toEqual([10.2]);
    expect(currentHolders([tang, futurefuel]).map((s) => s.percent_of_class)).toEqual([9.7, 5.7]);
  });

  it("cuts a purpose at a sentence", () => {
    expect(purposeExcerpt(futurefuel.purpose, 200)).toMatch(/\.$/);
    expect(purposeExcerpt(null)).toBeNull();
  });

  it("knows when the backend has no stakes yet", () => {
    expect(stakesNotSwitchedOn(new ApiError("Could not find the table 'public.stake_filings' in the schema cache", 404, "PGRST205"))).toBe(true);
    expect(stakesNotSwitchedOn(new ApiError("timeout", 500))).toBe(false);
  });

  it("reads the table's rows into plain JSON (saved for a return visit)", () => {
    const row = toStake({ ...elliott2026, percent_of_class: "4.900" as never, shares: "24308000" as never, filers: [{ name: "X", cik: null, percent: "4.9", shares: null }] as never, company: [LUV] as never });
    expect(row.percent_of_class).toBe(4.9);
    expect(row.shares).toBe(24308000);
    expect(row.filers).toEqual([{ name: "X", cik: null, percent: 4.9, shares: null }]);
    expect(row.company).toEqual(LUV);
    expect(JSON.parse(JSON.stringify(row))).toEqual(row);
  });
});

// --- Screens -------------------------------------------------------------------------------------
const mockNavigate = jest.fn();
const mockRoute = { params: undefined as { view?: string } | undefined };
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: mockNavigate }), useRoute: () => mockRoute }));
jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
jest.mock("../screens/FeedScreen", () => ({ FeedScreen: ({ segment }: { segment: unknown }) => segment }));
jest.mock("../screens/SignalsScreen", () => ({ SignalsScreen: ({ segment }: { segment: unknown }) => segment }));
jest.mock("../screens/CongressScreen", () => ({ CongressScreen: ({ segment }: { segment: unknown }) => segment }));
jest.mock("../screens/FundsScreen", () => ({ FundsScreen: ({ segment }: { segment: unknown }) => segment }));
jest.mock("../components/HeaderActions", () => ({ HeaderActions: () => null }));
jest.mock("../lib/prefetch", () => ({ prefetchLeaderboard: jest.fn() }));
jest.mock("../components/BrandRefresh", () => ({ useBrandRefresh: () => ({ scroll: {} }), BrandRefreshView: ({ children }: { children: unknown }) => children }));

const mockFeed = jest.fn();
const mockOne = jest.fn();
const mockCompany = jest.fn();
const mockOpenStake = jest.fn();
jest.mock("../hooks/useStakes", () => ({
  useStakeFeed: () => mockFeed(),
  useStake: () => mockOne(),
  useCompanyStakes: () => mockCompany(),
  useFilerStakes: () => ({ data: [] }),
  useOpenStake: () => mockOpenStake,
}));
const query = (over: object = {}) => ({ data: undefined, rows: [], isPending: false, isPaused: false, isError: false, isRefetching: false, isFetchingNextPage: false, hasNextPage: false, error: null, notSwitchedOn: false, refetch: jest.fn(), fetchNextPage: jest.fn(), ...over });
const missing = new ApiError("Could not find the table 'public.stake_filings' in the schema cache", 404, "PGRST205");

describe("Insiders › Stakes", () => {
  beforeEach(() => {
    mockOpenStake.mockClear();
    mockRoute.params = { view: "stakes" };
  });

  it("is the fifth view, opened by its link, and says when it is not switched on", async () => {
    mockFeed.mockReturnValue(query({ isError: true, error: missing, notSwitchedOn: true }));
    const { InsidersScreen } = require("../screens/InsidersScreen");
    await render(<InsidersScreen />);
    expect(screen.getAllByRole("tab").map((t) => t.props.accessibilityState.selected)).toEqual([false, false, false, false, true]);
    expect(screen.getByText("Stakes")).toBeTruthy();
    expect(screen.getByText("5% stakes aren't switched on yet.")).toBeTruthy();
  });

  it("lists filings in words and opens one", async () => {
    mockFeed.mockReturnValue(query({ rows: [futurefuel, elliott2026, elliott2024, tang] }));
    const { StakesScreen } = require("../screens/StakesScreen");
    await render(<StakesScreen />);
    const row = screen.getByLabelText(/^Elliott Investment Management is now below 5% of LUV \(4\.9%\)\. Activist, Schedule 13D amendment, filed/);
    // The kind in words; the form codes are in the info sheet.
    expect(screen.getByText(/^Passive · [A-Z]/)).toBeTruthy();
    expect(screen.getByText(/^Activist · amended · [A-Z]/)).toBeTruthy();
    // An amendment under the line says so, in place of the bare word "amended".
    expect(screen.getByText(/^Activist · now below 5% · [A-Z]/)).toBeTruthy();
    expect(screen.queryByText(/13D\/A/)).toBeNull();
    await fireEvent.press(row);
    expect(mockOpenStake).toHaveBeenCalledWith("0000902664-26-001872");
  });

  it("draws each stake as a ring round the company's mark, and words a stake that is gone or unread", async () => {
    const gone = { ...elliott2024, id: "gone", accession_number: "gone", percent_of_class: 0, shares: 0 };
    const unread = { ...tang, id: "unread", accession_number: "unread", percent_of_class: null, shares: null };
    mockFeed.mockReturnValue(query({ rows: [futurefuel, gone, unread] }));
    const { StakesScreen } = require("../screens/StakesScreen");
    await render(<StakesScreen />);
    // The lead's ring and one a row; decoration, so hidden from screen readers (the words say the figure).
    expect(screen.getAllByTestId("stake-ring", { includeHiddenElements: true })).toHaveLength(3);
    expect(screen.getByTestId("stakes-lead-ring", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryAllByTestId("stake-ring")).toHaveLength(0);
    // The figure column never reads "0%" or stays empty.
    expect(screen.getAllByTestId("stake-percent").map((el) => el.props.children)).toEqual(["9.7%", "Exited", "No figure"]);
    expect(screen.queryByText("0%")).toBeNull();
    expect(screen.getByLabelText(/^Elliott Investment Management no longer holds any LUV shares\. Activist, Schedule 13D amendment, filed/)).toBeTruthy();
  });
});

describe("a stake's page", () => {
  it("leads with the sentence, the figures and the purpose as filed, and links to EDGAR", async () => {
    mockOne.mockReturnValue(query({ data: futurefuel }));
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true as never);
    const { StakeScreen } = require("../screens/StakeScreen");
    await render(<StakeScreen route={{ params: { stakeId: futurefuel.id } } as never} navigation={{ navigate: mockNavigate } as never} />);
    expect(screen.getByText(/^222 Capital took a 9\.7% stake in/)).toBeTruthy();
    expect(screen.getAllByText("9.7%").length).toBeGreaterThan(1); // the stake, and each reporting person's
    expect(screen.getByText("4,271,275")).toBeTruthy();
    // The stake is a ring that holds its figure; beside it, the shares (with the class they are of) and the day it is from.
    expect(screen.getByTestId("stake-ring").props.accessibilityLabel).toMatch(/^9\.7% of \S/);
    expect(screen.getByTestId("stake-percent").props.children).toBe("9.7%");
    expect(screen.getByLabelText(/^Shares: 4,271,275, \S/)).toBeTruthy();
    expect(screen.getByLabelText(/^Date of the stake: [A-Z][a-z]{2} \d+, 20\d\d$/)).toBeTruthy();
    expect(screen.queryByLabelText(/^Of the class/)).toBeNull();
    // A short label under the headline; what 13D means waits behind the ⓘ.
    expect(screen.getByTestId("stake-kind").props.children).toBe("Activist · 13D");
    expect(screen.getByLabelText("About: 13D and 13G")).toBeTruthy();
    expect(screen.queryByText(/may try to influence the company, and says why below/)).toBeNull();
    expect(screen.getByTestId("stake-purpose")).toBeTruthy();
    // A pull-quote, not pages of legal text: the cross-reference to Item 3 and the "General" heading are gone.
    expect(screen.getByTestId("stake-purpose-quote").props.children).toMatch(/^The Reporting Persons intend to review their investments in the Issuer on a/);
    expect(screen.queryByText(/incorporated herein by reference/)).toBeNull();
    // The whole Item 4 opens in place.
    await fireEvent.press(screen.getByTestId("stake-purpose-more"));
    expect(screen.getByText(/^The information included in Item 3 of this Schedule 13D is incorporated herein by reference\./)).toBeTruthy();
    expect(screen.getByLabelText("Hide the full filing text")).toBeTruthy();
    expect(screen.getByText("4 reporting")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("stake-open-filing"));
    expect(open).toHaveBeenCalledWith("https://www.sec.gov/Archives/edgar/data/1337298/000149315226052855/primary_doc.xml");
    await fireEvent.press(screen.getByTestId("stake-open-company"));
    expect(mockNavigate).toHaveBeenCalledWith("CompanyDetail", { companyId: "ff", ticker: "FF" });
  });

  it("names the company, not the filer again, in the list of a filer's other stakes", async () => {
    const { StakeRow } = require("../components/StakeRow");
    await render(<StakeRow stake={futurefuel} today="2026-01-02" variant="filer" />);
    expect(screen.getByText("FF · FutureFuel")).toBeTruthy();
    expect(screen.queryByText(/222 Capital/)).toBeNull();
    // The sentence, filer included, is still what a screen reader hears.
    expect(screen.getByLabelText(/^222 Capital took a 9\.7% stake in FF\. Activist, Schedule 13D, filed/)).toBeTruthy();
  });

  it("says when it is not on record", async () => {
    const { StakeScreen } = require("../screens/StakeScreen");
    mockOne.mockReturnValue(query({ data: null }));
    await render(<StakeScreen route={{ params: { stakeId: "x" } } as never} navigation={{ navigate: mockNavigate } as never} />);
    expect(screen.getByText("This filing isn't on record.")).toBeTruthy();
  });

  it("says when the backend has no stakes, also from a link without an id", async () => {
    const { StakeScreen } = require("../screens/StakeScreen");
    mockOne.mockReturnValue(query({ isError: true, error: missing, notSwitchedOn: true }));
    await render(<StakeScreen route={{ params: undefined } as never} navigation={{ navigate: mockNavigate } as never} />);
    expect(screen.getByText("5% stakes aren't switched on yet.")).toBeTruthy();
  });
});

describe("a company's 5% holders", () => {
  it("lists current holders and draws nothing without them", async () => {
    const { CompanyStakesSection } = require("../components/CompanyStakes");
    mockCompany.mockReturnValue(query({ data: [elliott2024] }));
    const a = await render(<CompanyStakesSection companyId="luv" now={Date.now()} />);
    expect(await screen.findByText("5% holders")).toBeTruthy();
    expect(screen.getByText("One holder has filed a stake of 5% or more, as an activist.")).toBeTruthy();
    expect(screen.getByText("10.2%")).toBeTruthy();
    a.unmount();
    mockCompany.mockReturnValue(query({ data: [elliott2024, elliott2026] }));
    const b = await render(<CompanyStakesSection companyId="luv" now={Date.now()} />);
    expect(b.toJSON()).toBeNull();
    b.unmount();
    mockCompany.mockReturnValue(query({ isError: true, error: missing, notSwitchedOn: true }));
    const c = await render(<CompanyStakesSection companyId="luv" now={Date.now()} />);
    expect(c.toJSON()).toBeNull();
  });
});

describe("the stake that leads the list", () => {
  const { pickStakeLead } = require("../components/StakesLead") as typeof import("../components/StakesLead");
  const row = (id: string, schedule: "13D" | "13G", is_amendment: boolean) => ({ id, schedule, is_amendment }) as unknown as Stake;
  it("is the newest activist's first filing, then an activist's amendment, then any first filing", () => {
    expect(pickStakeLead([row("a", "13G", false), row("b", "13D", true), row("c", "13D", false)])?.id).toBe("c");
    expect(pickStakeLead([row("a", "13G", true), row("b", "13D", true)])?.id).toBe("b");
    expect(pickStakeLead([row("a", "13G", true), row("b", "13G", false)])?.id).toBe("b");
    expect(pickStakeLead([])).toBeNull();
  });
});
