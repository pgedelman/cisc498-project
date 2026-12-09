import { act, render, screen } from "@testing-library/react-native";
import { StyleSheet, View } from "react-native";
import { HeroFlightLayer, HeroSourceMark, HeroTargetMark, heroKey, launchFlight, noteTouch, resetHeroFlight, setHeroMeasure } from "../components/HeroFlight";
import { HeroLogo, TickerAvatar } from "../components/ui";
import { flightAt, flightDuration, onScreen, pickSource, pushedCompany, pushedHero, ROW_REACH, TOUCH_WINDOW_MS } from "../lib/heroFlight";

let mockReduceMotion = false;
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual("react-native-reanimated"),
  useReducedMotion: () => mockReduceMotion,
}));

const win = { width: 390, height: 844 };
const rect = (x: number, y: number, size = 42) => ({ x, y, width: size, height: size });

describe("which logo was tapped", () => {
  const touch = { x: 200, y: 400, at: 1000 };

  it("is the one nearest the finger", () => {
    // The same ticker on the tape (top) and in a watched row (under the finger).
    expect(pickSource([rect(300, 70, 18), rect(24, 380)], touch, 1100, win)).toBe(1);
  });

  it("is none when the touch is old, or there was none", () => {
    expect(pickSource([rect(24, 380)], touch, 1000 + TOUCH_WINDOW_MS + 1, win)).toBeNull();
    expect(pickSource([rect(24, 380)], null, 1100, win)).toBeNull();
  });

  it("is none when no logo is in reach of the finger or on screen", () => {
    expect(pickSource([rect(24, 400 + ROW_REACH + 40)], touch, 1100, win)).toBeNull();
    expect(pickSource([rect(24, 900), rect(-80, 400), null], touch, 1100, win)).toBeNull();
    expect(pickSource([], touch, 1100, win)).toBeNull();
  });

  it("knows what is on screen", () => {
    expect(onScreen(rect(10, 10), win)).toBe(true);
    expect(onScreen({ x: 10, y: 10, width: 0, height: 0 }, win)).toBe(false);
    expect(onScreen({ x: Number.NaN, y: 10, width: 20, height: 20 }, win)).toBe(false);
    expect(onScreen(rect(400, 10), win)).toBe(false);
    expect(onScreen(null, win)).toBe(false);
  });
});

describe("the flight", () => {
  const from = rect(24, 500, 42);
  const to = rect(24, 108, 28);

  it("starts on the tapped logo and lands exactly on the page's logo", () => {
    expect(flightAt(from, to, 0)).toEqual({ cx: 45, cy: 521, size: 42 });
    expect(flightAt(from, to, 1)).toEqual({ cx: 38, cy: 122, size: 28 });
    const mid = flightAt(from, to, 0.5);
    expect(mid.cy).toBeCloseTo(321.5);
    expect(mid.size).toBe(35);
    // Never past either end.
    expect(flightAt(from, to, 1.4)).toEqual(flightAt(from, to, 1));
    expect(flightAt(from, to, -1)).toEqual(flightAt(from, to, 0));
  });

  it("is always short: 260 to 340 ms", () => {
    expect(flightDuration(rect(24, 130), rect(24, 108, 28))).toBe(260);
    expect(flightDuration(rect(300, 800), rect(24, 108, 28))).toBe(340);
    const middling = flightDuration(rect(24, 500), rect(24, 108, 28));
    expect(middling).toBeGreaterThan(260);
    expect(middling).toBeLessThan(340);
  });
});

describe("when a company page was pushed", () => {
  const tabs = { key: "tabs", name: "MainTabs" };
  const company = (key: string, ticker?: string) => ({ key, name: "CompanyDetail", params: { companyId: "c", ticker } });

  it("gives the ticker of a company page that is new on top", () => {
    expect(pushedCompany({ routes: [tabs] }, { routes: [tabs, company("a", "intc")], index: 1 })).toBe("INTC");
  });

  it("is nothing for going back, another kind of page, a restored stack or a page without a ticker", () => {
    const a = company("a", "INTC");
    expect(pushedCompany({ routes: [tabs, a, company("b", "KO")] }, { routes: [tabs, a], index: 1 })).toBeNull();
    expect(pushedCompany({ routes: [tabs] }, { routes: [tabs, { key: "s", name: "Settings" }], index: 1 })).toBeNull();
    expect(pushedCompany(undefined, { routes: [tabs, a], index: 1 })).toBeNull();
    expect(pushedCompany({ routes: [tabs, a] }, { routes: [tabs, a], index: 1 })).toBeNull();
    expect(pushedCompany({ routes: [tabs] }, { routes: [tabs, company("a")], index: 1 })).toBeNull();
  });
});

describe("when a member's or a fund's page was pushed", () => {
  const tabs = { key: "tabs", name: "MainTabs" };
  it("names the portrait or the fund's logo that should fly there", () => {
    expect(pushedHero({ routes: [tabs] }, { routes: [tabs, { key: "m", name: "CongressMember", params: { memberId: "p000197" } }], index: 1 })).toBe("MEMBER:P000197");
    expect(pushedHero({ routes: [tabs] }, { routes: [tabs, { key: "f", name: "Fund", params: { fundId: "brk" } }], index: 1 })).toBe("FUND:BRK");
    expect(pushedHero({ routes: [tabs] }, { routes: [tabs, { key: "c", name: "CompanyDetail", params: { companyId: "c", ticker: "intc" } }], index: 1 })).toBe("INTC");
    // Going back, or a page with nothing to land on, is nothing.
    const m = { key: "m", name: "CongressMember", params: { memberId: "p1" } };
    expect(pushedHero({ routes: [tabs, m] }, { routes: [tabs], index: 0 })).toBeNull();
    expect(pushedHero({ routes: [tabs] }, { routes: [tabs, { key: "s", name: "Stake", params: { stakeId: "x" } }], index: 1 })).toBeNull();
    expect(heroKey("member", "p000197")).toBe("MEMBER:P000197");
    expect(heroKey("fund", null)).toBeNull();
  });
});

describe("HeroFlightLayer", () => {
  const layer = <HeroFlightLayer renderLogo={(ticker, logoUrl, size) => <TickerAvatar ticker={ticker} logoUrl={logoUrl} size={size} />} />;
  const flying = () => screen.queryAllByTestId("hero-flight", { includeHiddenElements: true });
  /** Time passes in small steps, letting the measuring promises settle between them. */
  const run = async (ms: number) => {
    for (let t = 0; t < ms; t += 10) {
      await act(async () => {
        jest.advanceTimersByTime(10);
        for (let i = 0; i < 6; i++) await Promise.resolve();
      });
    }
  };
  const first = (id: string) => screen.getByTestId(id, { includeHiddenElements: true }).children[0] as unknown as { props: { style: unknown } };

  beforeEach(() => {
    jest.useFakeTimers();
    mockReduceMotion = false;
    resetHeroFlight();
  });
  afterEach(() => jest.useRealTimers());

  it("does nothing when no logo of that company is on screen", async () => {
    await render(<View>{layer}</View>);
    await act(async () => launchFlight("INTC"));
    await run(50);
    expect(flying()).toHaveLength(0);
  });

  it("does nothing with Reduce Motion", async () => {
    mockReduceMotion = true;
    await render(
      <View>
        <TickerAvatar ticker="INTC" />
        {layer}
      </View>,
    );
    noteTouch(40, 400);
    await act(async () => launchFlight("INTC"));
    await run(50);
    expect(flying()).toHaveLength(0);
  });

  it("gives up, and shows the page's logo, when the tapped logo cannot be measured", async () => {
    await render(
      <View>
        <TickerAvatar ticker="INTC" />
        <HeroLogo ticker="INTC" />
        {layer}
      </View>,
    );
    noteTouch(40, 400);
    await act(async () => launchFlight("INTC"));
    // While the logos are being measured the page's logo is held back, so it never shows for a frame first.
    expect(screen.getByTestId("hero-logo").props.style.opacity).toBe(0);
    await run(200);
    expect(flying()).toHaveLength(0);
    expect(screen.getByTestId("hero-logo").props.style.opacity).toBe(1);
  });

  it("flies a member's portrait from the row to the top of their page, then hands over", async () => {
    let asked = 0;
    setHeroMeasure(async () => (asked++ < 1 ? rect(24, 380, 42) : rect(24, 120, 84)));
    const draw = (size: number) => <View style={{ width: size, height: size }} />;
    await render(
      <View>
        <View testID="row"><HeroSourceMark heroKey={heroKey("member", "p1")} size={42} draw={draw} /></View>
        <HeroTargetMark heroKey={heroKey("member", "p1")} size={84} draw={draw} />
        {layer}
      </View>,
    );
    noteTouch(60, 400);
    await act(async () => launchFlight("MEMBER:P1"));
    await run(10);
    expect(flying()).toHaveLength(1);
    expect(screen.getByTestId("hero-mark").props.style.opacity).toBe(0);
    await run(600);
    // Landed: no copy left in the air, and the page's portrait is shown.
    expect(flying()).toHaveLength(0);
    expect(screen.getByTestId("hero-mark").props.style.opacity).toBe(1);
  });

  it("lifts the tapped logo, flies it to the page's logo, then hands over", async () => {
    // Two INTC logos are on screen (the tape and a watched row); afterwards only the page's logo is measured.
    const rects = [rect(300, 70, 18), rect(24, 380, 42)];
    let asked = 0;
    setHeroMeasure(async () => (asked < 2 ? rects[asked++] : rect(24, 108, 28)));
    await render(
      <View>
        <View testID="tape"><TickerAvatar ticker="INTC" size={18} /></View>
        <View testID="row"><TickerAvatar ticker="INTC" logoUrl="https://logos.example/intc.png" /></View>
        <HeroLogo ticker="INTC" />
        {layer}
      </View>,
    );
    const opacity = (id: string) => (StyleSheet.flatten(first(id).props.style as never) as { opacity?: number }).opacity;
    noteTouch(60, 400);
    await act(async () => launchFlight("intc"));
    await run(10);
    // The copy is in the air; the row's own logo and the page's logo are both unseen, so there is only ever one.
    expect(flying()).toHaveLength(1);
    expect(opacity("row")).toBe(0);
    expect(opacity("tape")).toBe(1);
    expect(screen.getByTestId("hero-logo").props.style.opacity).toBe(0);
    // It waits until two readings of the landing place agree, then flies for at most 340 ms.
    await run(120);
    expect(flying()).toHaveLength(1);
    await run(420);
    expect(flying()).toHaveLength(0);
    expect(screen.getByTestId("hero-logo").props.style.opacity).toBe(1);
    expect(opacity("row")).toBe(1);
  });

  it("puts the lifted logo back when the page never says where to land", async () => {
    setHeroMeasure(async () => rect(24, 380, 42));
    await render(
      <View>
        <View testID="row"><TickerAvatar ticker="KO" /></View>
        {layer}
      </View>,
    );
    const opacity = () => (StyleSheet.flatten(first("row").props.style as never) as { opacity?: number }).opacity;
    noteTouch(40, 400);
    await act(async () => launchFlight("KO"));
    await run(10);
    expect(flying()).toHaveLength(1);
    expect(opacity()).toBe(0);
    await run(750);
    expect(flying()).toHaveLength(0);
    expect(opacity()).toBe(1);
  });

  it("leaves at once the second time: the top of a company page is where it was", async () => {
    let asked = 0;
    setHeroMeasure(async () => (asked++ < 1 ? rect(24, 380, 42) : rect(24, 108, 28)));
    const view = await render(
      <View>
        <View testID="row"><TickerAvatar ticker="INTC" /></View>
        <HeroLogo ticker="INTC" />
        {layer}
      </View>,
    );
    noteTouch(60, 400);
    await act(async () => launchFlight("INTC"));
    await run(600);
    expect(flying()).toHaveLength(0);

    // A second company is opened, and its page has not appeared yet (slow to load).
    asked = 0;
    await view.rerender(
      <View>
        <View testID="row"><TickerAvatar ticker="KO" /></View>
        {layer}
      </View>,
    );
    noteTouch(60, 400);
    await act(async () => launchFlight("KO"));
    await run(10);
    expect(flying()).toHaveLength(1);
    // It has flown and is waiting where the logo will be; when the page arrives it hands over.
    await run(400);
    expect(flying()).toHaveLength(1);
    await view.rerender(
      <View>
        <View testID="row"><TickerAvatar ticker="KO" /></View>
        <HeroLogo ticker="KO" />
        {layer}
      </View>,
    );
    expect(screen.getByTestId("hero-logo").props.style.opacity).toBe(0);
    await run(250);
    expect(flying()).toHaveLength(0);
    expect(screen.getByTestId("hero-logo").props.style.opacity).toBe(1);
  });

  it("does not fly from a logo the finger was nowhere near", async () => {
    setHeroMeasure(async () => rect(24, 380, 42));
    await render(
      <View>
        <TickerAvatar ticker="KO" />
        <HeroLogo ticker="KO" />
        {layer}
      </View>,
    );
    noteTouch(200, 780);
    await act(async () => launchFlight("KO"));
    await run(10);
    expect(flying()).toHaveLength(0);
    expect(screen.getByTestId("hero-logo").props.style.opacity).toBe(1);
  });
});
