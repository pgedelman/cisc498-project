import { fireEvent, render, screen } from "@testing-library/react-native";
import { EarningsControlRow, EarningsDayPicker, EarningsFilterChips } from "../components/EarningsControls";
import { EarningsResultRow } from "../components/EarningsResultRow";
import { EarningsRow } from "../components/EarningsRow";
import { CompanyEarningsSection } from "../components/CompanySections";
import type { CompanyEarnings, EarningsEvent } from "../lib/earnings";
import { trackRecord } from "../lib/earningsInsight";
import { StyleSheet } from "react-native";
import { colors } from "../theme";

const event = (over: Partial<EarningsEvent> = {}): EarningsEvent => ({
  company_id: "c1",
  ticker: "NBIS",
  company_name: "Nebius Group N.V.",
  logo_url: null,
  market_cap: 2e10,
  report_date: "2026-11-12",
  hour: "bmo",
  fiscal_year: 2026,
  fiscal_quarter: 3,
  eps_estimate: -0.7,
  eps_actual: 0.3,
  eps_surprise_pct: 1.4286,
  revenue_estimate: 100,
  revenue_actual: 106,
  insider_buys_30d: 0,
  insider_sells_30d: 0,
  report_id: null,
  report_score: null,
  ...over,
});

describe("Earnings rows", () => {
  it("gives a result one headline number with its word, and the rest in one muted line", async () => {
    await render(<EarningsResultRow event={event()} reaction={{ move: -0.168, window: "same-day", day: "2026-11-12" }} when="Before the open" onPress={() => {}} />);
    // The same style as every earnings row: the ticker in bold, the company and when under it.
    expect(screen.getByText("NBIS")).toBeTruthy();
    expect(screen.getByText("Nebius Group · Before the open")).toBeTruthy();
    // The one number in colour, in the mono face; its word small under it.
    const number = screen.getByText("143%");
    expect(StyleSheet.flatten(number.props.style)).toMatchObject({ color: colors.buy, fontFamily: "GeistMono-Medium" });
    expect(screen.getByText("beat est.")).toBeTruthy();
    const facts = screen.getByText("EPS $0.30 vs −$0.70 estimate · Revenue beat by 6.0% · Stock fell 16.8% that day");
    expect(StyleSheet.flatten(facts.props.style)).toMatchObject({ color: colors.textMuted });
    const row = screen.getByTestId("earnings-result-NBIS");
    expect(row.props.accessibilityLabel).toContain("Beat by 143%");
    expect(row.props.accessibilityLabel).toContain("Stock fell 16.8% that day, from stored closes.");
  });

  it("says a miss with its word", async () => {
    await render(<EarningsResultRow event={event({ eps_actual: 0.1, eps_estimate: 0.8, eps_surprise_pct: -0.875 })} onPress={() => {}} />);
    expect(screen.getByText("missed est.")).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByText("88%").props.style)).toMatchObject({ color: colors.sell });
  });

  it("leaves out what it does not have", async () => {
    await render(<EarningsResultRow event={event({ eps_estimate: null, eps_surprise_pct: null, revenue_estimate: null, revenue_actual: null })} onPress={() => {}} />);
    expect(screen.getByText("Reported")).toBeTruthy();
    expect(screen.queryByText(/Revenue/)).toBeNull();
    expect(screen.queryByText(/Stock/)).toBeNull();
  });

  it("puts one line of context under an upcoming row: insiders first", async () => {
    const record = trackRecord([
      { fiscal_year: 2026, fiscal_quarter: 1, eps_actual: 1.2, eps_estimate: 1 },
      { fiscal_year: 2026, fiscal_quarter: 2, eps_actual: 0.8, eps_estimate: 1 },
    ]);
    await render(
      <EarningsRow
        event={event({ eps_actual: null, eps_surprise_pct: null, report_date: "2026-11-18" })}
        today="2026-11-17"
        when={null}
        record={record}
        insiders={{ buyers: 2, buys: 3, total: 1e6, latest: "2026-11-01" }}
        onPress={() => {}}
      />,
    );
    expect(screen.getByText("2 insiders bought $1.0M in\u00A0the\u00A0last\u00A090\u00A0days", { includeHiddenElements: true })).toBeTruthy();
    // One line only: the record waits for a row without insider buying.
    expect(screen.queryByText(/Beat estimates/, { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText("Nebius Group · $20.0B")).toBeTruthy();
    const label = screen.getByTestId("earnings-row-NBIS").props.accessibilityLabel as string;
    expect(label).toContain("Reports before the open. EPS estimate −$0.70.");
    expect(label.replace(/\u00A0/g, " ")).toContain("2 insiders bought $1.0M in the last 90 days.");
  });

  it("without insider buying, says the record in one short muted phrase, with when on the second line", async () => {
    const record = trackRecord([
      { fiscal_year: 2026, fiscal_quarter: 1, eps_actual: 1.2, eps_estimate: 1 },
      { fiscal_year: 2026, fiscal_quarter: 2, eps_actual: 0.8, eps_estimate: 1 },
    ]);
    await render(<EarningsRow event={event({ eps_actual: null, eps_surprise_pct: null, report_date: "2026-11-18" })} today="2026-11-17" when="After the close" record={record} insiders={null} onPress={() => {}} />);
    expect(screen.getByText("Nebius Group · $20.0B · After the close")).toBeTruthy();
    const phrase = screen.getByText("Beat 1 of last 2", { includeHiddenElements: true });
    expect(StyleSheet.flatten(phrase.props.style)).toMatchObject({ color: colors.textMuted });
    // Said once, in words: no dots, and the miss is not named in red on the row.
    expect(screen.queryByText(/missed/, { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId("earnings-record-dots", { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText("−$0.70")).toBeTruthy();
    expect(screen.getByText("est.")).toBeTruthy();
    const label = screen.getByTestId("earnings-row-NBIS").props.accessibilityLabel as string;
    expect(label).toContain("Against estimates over the last 2 quarters: 1 beat, 1 missed.");
  });

  it("draws the biggest report of a group like every other: the ticker in bold, never the company in the serif", async () => {
    await render(<EarningsRow event={event({ ticker: "WMT", company_name: "Walmart Inc.", market_cap: 979.9e9, eps_actual: null, eps_surprise_pct: null })} when={null} record={null} insiders={null} lead onPress={() => {}} />);
    expect(StyleSheet.flatten(screen.getByText("WMT").props.style)).toMatchObject({ fontFamily: "Geist-SemiBold" });
    expect(screen.getByText("Walmart · $979.9B")).toBeTruthy();
  });

  it("adds how much a big mover usually moves to the same muted phrase", async () => {
    const record = trackRecord([
      { fiscal_year: 2026, fiscal_quarter: 1, eps_actual: 1.2, eps_estimate: 1 },
      { fiscal_year: 2026, fiscal_quarter: 2, eps_actual: 1.2, eps_estimate: 1 },
    ]);
    await render(
      <EarningsRow
        event={event({ eps_actual: null, eps_surprise_pct: null, report_date: "2026-11-18" })}
        today="2026-11-17"
        when={null}
        record={record}
        bigMove={{ average: 0.09, reports: 4, usual: true, last: { move: 0.1, window: "next-day", day: "2026-08-01", fiscal_year: 2026, fiscal_quarter: 2 } }}
        insiders={null}
        onPress={() => {}}
      />,
    );
    expect(screen.getByText("Beat 2 of last 2 · usually moves ±9%", { includeHiddenElements: true })).toBeTruthy();
  });
});

describe("the one row of controls", () => {
  it("holds the week, its days and the filters, and drops none of them", async () => {
    const onView = jest.fn();
    const onDay = jest.fn();
    const onFilter = jest.fn();
    await render(
      <EarningsControlRow
        views={[
          { value: "upcoming", label: "This week", accessibilityLabel: "This week", testID: "v-up" },
          { value: "reported", label: "Just reported", accessibilityLabel: "Just reported", testID: "v-rep" },
        ]}
        view="upcoming"
        onView={onView}
        days={[
          { value: "week", label: "Week", accessibilityLabel: "The whole week", testID: "d-week" },
          { value: "2026-11-17", label: "Today", count: 10, accessibilityLabel: "Today, 10 reports", testID: "d-today" },
        ]}
        day="week"
        onDay={onDay}
        filters={[
          { value: "all", label: "All", accessibilityLabel: "All companies", testID: "f-all" },
          { value: "insiders", label: "Insiders bought", count: 5, accessibilityLabel: "Insiders bought, 5 companies", testID: "f-ins" },
          { value: "movers", label: "Big movers", count: 3, accessibilityLabel: "Big movers, 3 companies", testID: "f-mov" },
        ]}
        filter="insiders"
        onFilter={onFilter}
        none="all"
      />,
    );
    // One scrolling row; "All" is the chip that is on, tapped again.
    expect(screen.getAllByTestId("earnings-controls")).toHaveLength(1);
    expect(screen.queryByTestId("f-all")).toBeNull();
    await fireEvent.press(screen.getByTestId("v-rep"));
    expect(onView).toHaveBeenCalledWith("reported");
    await fireEvent.press(screen.getByTestId("d-today"));
    expect(onDay).toHaveBeenCalledWith("2026-11-17");
    await fireEvent.press(screen.getByTestId("f-mov"));
    expect(onFilter).toHaveBeenCalledWith("movers");
    await fireEvent.press(screen.getByTestId("f-ins"));
    expect(onFilter).toHaveBeenLastCalledWith("all");
  });
});

describe("the controls", () => {
  it("picks a day, and says each day's count to a screen reader", async () => {
    const onChange = jest.fn();
    await render(
      <EarningsDayPicker
        options={[
          { value: "week", label: "Week", accessibilityLabel: "The whole week", testID: "d-week" },
          { value: "2026-11-17", label: "Today", count: 10, accessibilityLabel: "Today, 10 reports", testID: "d-today" },
        ]}
        value="2026-11-17"
        onChange={onChange}
      />,
    );
    expect(screen.getByText("10")).toBeTruthy();
    expect(screen.getByTestId("d-today").props.accessibilityState).toMatchObject({ selected: true });
    fireEvent.press(screen.getByTestId("d-week"));
    expect(onChange).toHaveBeenCalledWith("week");
  });

  it("turns a filter off when the chip that is on is tapped again", async () => {
    const onChange = jest.fn();
    const options = [
      { value: "all", label: "All", accessibilityLabel: "All companies", testID: "f-all" },
      { value: "insiders", label: "Insiders bought", count: 5, accessibilityLabel: "Insiders bought, 5 companies", testID: "f-ins" },
    ];
    await render(<EarningsFilterChips options={options} value="insiders" onChange={onChange} none="all" />);
    expect(screen.getByLabelText("Insiders bought, 5 companies").props.accessibilityState).toMatchObject({ selected: true });
    fireEvent.press(screen.getByTestId("f-ins"));
    expect(onChange).toHaveBeenCalledWith("all");
  });
});

describe("the company's earnings", () => {
  const rows: CompanyEarnings[] = [
    { fiscal_year: 2026, fiscal_quarter: 4, report_date: "2026-11-19", hour: "amc", period_end: null, eps_estimate: 1.1, eps_actual: null, eps_surprise_pct: null, revenue_estimate: 5e9, revenue_actual: null },
    { fiscal_year: 2026, fiscal_quarter: 3, report_date: "2026-08-20", hour: "amc", period_end: null, eps_estimate: 1, eps_actual: 1.2, eps_surprise_pct: 0.2, revenue_estimate: null, revenue_actual: null },
    { fiscal_year: 2026, fiscal_quarter: 2, report_date: null, hour: null, period_end: null, eps_estimate: 1, eps_actual: 0.8, eps_surprise_pct: -0.2, revenue_estimate: null, revenue_actual: null },
  ];

  it("counts down, charts estimate against actual, and says the usual move is history", async () => {
    await render(
      <CompanyEarningsSection
        rows={rows}
        today="2026-11-17"
        move={{ average: 0.091, reports: 4, usual: true, last: { move: -0.05, window: "next-day", day: "2026-08-21", fiscal_year: 2026, fiscal_quarter: 3 } }}
      />,
    );
    expect(screen.getByText("Reports in 2 days")).toBeTruthy();
    expect(screen.getByText("Thu, Nov 19 · after the close")).toBeTruthy();
    expect(screen.getByText("Usually moves ±9.1% after reports")).toBeTruthy();
    expect(screen.getByText(/History, not a forecast/)).toBeTruthy();
    expect(screen.getByText("Beat estimates 1 of last 2", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByLabelText(/Earnings per share, estimate against actual\. Beat estimates in 1 of the last 2 quarters\./)).toBeTruthy();
  });

  it("with one measured report, says what happened, not what is usual", async () => {
    await render(
      <CompanyEarningsSection rows={rows} today="2026-11-17" move={{ average: 0.05, reports: 1, usual: false, last: { move: -0.05, window: "next-day", day: "2026-08-21", fiscal_year: 2026, fiscal_quarter: 3 } }} />,
    );
    expect(screen.queryByText(/Usually moves/)).toBeNull();
    expect(screen.getByText(/Too few dated reports to say what is usual/)).toBeTruthy();
  });
});
