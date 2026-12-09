/**
 * The header of a tab: one line with the title and the actions, no app name (Today's masthead keeps
 * it), pinned by the tab's frame over the top of the list while the list keeps a blank where it
 * stood; and the soft edge behind it, which a screen can also use by itself under the status bar.
 */
import { act, render, screen, within } from "@testing-library/react-native";
import { memo, useState } from "react";
import { Platform, StyleSheet, Text } from "react-native";
import Animated from "react-native-reanimated";

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  // An iPhone with a Dynamic Island and a home indicator. (Built here: the factory runs before this file's constants.)
  const insets = { top: 59, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});

import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { ScrollEdge, softEdge, StatusBarEdge } from "../components/FadeScroll";
import { createHeaderStore, wheelThrough } from "../components/TabChrome";
import { BrandBar, ScreenHeader } from "../components/ui";
import { setAccessibilitySettingsForTest } from "../lib/accessibilitySettings";
import { HEADER, headerHeight } from "../lib/chrome";
import { colors } from "../theme";

const TOP = 59;
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const hidden = { includeHiddenElements: true } as const;

let lastPull: ReturnType<typeof useBrandRefresh> | null = null;

/** A tab's page as every tab builds it: the frame, the list, the header as the list's first thing. */
function Page({ topInset, masthead = false, header = true }: { topInset?: number; masthead?: boolean; header?: boolean }) {
  const pull = useBrandRefresh(false, () => {});
  lastPull = pull;
  const actions = <Text testID="actions">actions</Text>;
  return (
    <BrandRefreshView refresh={pull} topInset={topInset}>
      <Animated.ScrollView {...pull.scroll} testID="list">
        {!header ? null : masthead ? (
          <BrandBar right={actions} />
        ) : (
          <ScreenHeader title="Insiders" right={actions} aside={<Text testID="aside">i</Text>} inset={topInset !== 0} />
        )}
        <Text>first row</Text>
      </Animated.ScrollView>
    </BrandRefreshView>
  );
}

afterEach(() => {
  setAccessibilitySettingsForTest(null);
  lastPull = null;
});

describe("a tab's header", () => {
  it("is one line: the title, the screen's own control, then the actions, and no app name", async () => {
    await render(<ScreenHeader title="Filings" right={<Text testID="actions">actions</Text>} aside={<Text testID="aside">i</Text>} />);
    const title = screen.getByRole("header", { name: "Filings" });
    expect(title.props.numberOfLines).toBe(1);
    expect(flat(title)).toMatchObject({ fontFamily: "InstrumentSerif-Regular", fontSize: HEADER.titleRest });
    expect(screen.getByTestId("aside")).toBeTruthy();
    expect(screen.getByTestId("actions")).toBeTruthy();
    expect(screen.queryByText("InsiderPulse")).toBeNull();
    expect(screen.queryByLabelText("InsiderPulse")).toBeNull();
    // With no frame around it (a test, a page that does not pull to refresh) it is drawn in place.
    expect(screen.queryByTestId("pinned-header")).toBeNull();
    expect(screen.queryByTestId("pinned-header-room")).toBeNull();
  });

  it("only Today's masthead carries the name", async () => {
    await render(<BrandBar right={<Text testID="actions">actions</Text>} />);
    expect(screen.getByLabelText("InsiderPulse")).toBeTruthy();
    expect(screen.getByText("InsiderPulse")).toBeTruthy();
    expect(screen.getByTestId("actions")).toBeTruthy();
  });

  it("is pinned over the top of its list, which keeps a blank of the same height where it stood", async () => {
    await render(<Page />);
    const pinned = screen.getByTestId("pinned-header");
    // Drawn once, by the frame: the title, the screen's control and the actions are all in the pinned line.
    expect(within(pinned).getByRole("header", { name: "Insiders" })).toBeTruthy();
    expect(within(pinned).getByTestId("aside")).toBeTruthy();
    expect(within(pinned).getByTestId("actions")).toBeTruthy();
    expect(screen.getAllByText("Insiders")).toHaveLength(1);
    expect(flat(pinned)).toMatchObject({ position: "absolute", top: 0, left: 0, right: 0 });
    // Not inside the list any more: only the blank is.
    const list = screen.getByTestId("list");
    expect(within(list).queryByText("Insiders")).toBeNull();
    const room = within(list).getByTestId("pinned-header-room");
    expect(flat(room).height).toBe(headerHeight(TOP));
    expect(headerHeight(TOP)).toBe(TOP + HEADER.top + HEADER.row + HEADER.bottom);
    expect(within(list).getByText("first row")).toBeTruthy();
  });

  it("at the top of the page lets a finger on its blank parts through to the page, and has no edge yet", async () => {
    await render(<Page />);
    // Nothing has scrolled under it: touches fall through to the list (to scroll it, to pull it down).
    expect(screen.getByTestId("pinned-header").props.pointerEvents).toBe("box-none");
    const edge = screen.getByTestId("header-edge", hidden);
    // The edge covers the status bar and the line, then fades for a little under them; it never takes a touch.
    expect(flat(edge)).toMatchObject({ position: "absolute", top: 0, height: headerHeight(TOP) + HEADER.tail, pointerEvents: "none" });
    expect(edge.props.accessibilityElementsHidden).toBe(true);
  });

  it("follows the list's scroll position, on every platform", async () => {
    await render(<Page />);
    const pull = lastPull!;
    expect(pull.frame.scrollY.value).toBe(0);
    // The handler every tab's list is given reads how far the page has gone under the header.
    const handler = pull.scroll.onScroll as unknown as { workletEventHandler: { listeners: Record<string, (e: unknown) => void> } };
    await act(async () => handler.workletEventHandler.listeners.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 120 }, contentInset: { top: 0 } } }));
    expect(pull.frame.scrollY.value).toBe(120);
    await act(async () => handler.workletEventHandler.listeners.onScroll({ nativeEvent: { contentOffset: { x: 0, y: -40 } } }));
    expect(pull.frame.scrollY.value).toBe(-40);
  });

  it("stands above a list that starts below the status bar, which then keeps no blank for it", async () => {
    await render(<Page topInset={0} />);
    const pinned = screen.getByTestId("pinned-header");
    expect(within(pinned).getByRole("header", { name: "Insiders" })).toBeTruthy();
    // In the flow, above the list: headings that stick to the list's top stay visible under it.
    expect(flat(pinned).position).toBeUndefined();
    expect(pinned.props.pointerEvents).toBe("auto");
    expect(screen.queryByTestId("pinned-header-room")).toBeNull();
    // Only a short fade hangs from it onto the list.
    expect(flat(screen.getByTestId("header-edge", hidden))).toMatchObject({ top: "100%", height: HEADER.tail });
  });

  it("pins Today's masthead the same way, with no space under its line", async () => {
    await render(<Page masthead />);
    const pinned = screen.getByTestId("pinned-header");
    expect(within(pinned).getByLabelText("InsiderPulse")).toBeTruthy();
    expect(within(pinned).getByTestId("actions")).toBeTruthy();
    expect(flat(screen.getByTestId("pinned-header-room")).height).toBe(headerHeight(TOP, 0));
  });

  it("is taken down when the page stops drawing it", async () => {
    const view = await render(<Page />);
    expect(screen.getByTestId("pinned-header")).toBeTruthy();
    await view.rerender(<Page header={false} />);
    expect(screen.queryByTestId("pinned-header")).toBeNull();
    expect(screen.getByText("first row")).toBeTruthy();
  });

  it("gets a plain line under it with Increase Contrast", async () => {
    await render(<Page />);
    expect(screen.queryByTestId("header-line", hidden)).toBeNull();
    await act(async () => setAccessibilitySettingsForTest({ increaseContrast: true }));
    expect(flat(screen.getByTestId("header-line", hidden))).toMatchObject({ top: headerHeight(TOP, 0), height: 1, backgroundColor: colors.textFaint });
  });

  it("pinned, its actions still do not redraw with the list, and the title follows a new one", async () => {
    let draws = 0;
    // As the three header actions are: memoised, taking nothing from the tab.
    const Actions = memo(function Actions() {
      draws += 1;
      return <Text testID="actions">actions</Text>;
    });
    let bump: () => void = () => {};
    function Tab() {
      const [n, setN] = useState(0);
      bump = () => setN((v) => v + 1);
      const pull = useBrandRefresh(false, () => {});
      return (
        <BrandRefreshView refresh={pull}>
          <Animated.ScrollView {...pull.scroll}>
            {/* A new header element on every render of the tab, as a list's header is. */}
            <ScreenHeader title={n < 30 ? "Insiders" : "Filings"} right={<Actions />} />
            <Text>{`row ${n}`}</Text>
          </Animated.ScrollView>
        </BrandRefreshView>
      );
    }
    await render(<Tab />);
    const mounted = draws;
    expect(mounted).toBe(1);
    // A feed's pages, charts and live rows arriving: 29 redraws of the tab.
    for (let i = 0; i < 29; i++) await act(async () => bump());
    expect(draws - mounted).toBe(0);
    expect(within(screen.getByTestId("pinned-header")).getByText("Insiders")).toBeTruthy();
    // What the page says its header is, the pinned header shows.
    await act(async () => bump());
    expect(within(screen.getByTestId("pinned-header")).getByText("Filings")).toBeTruthy();
    expect(screen.queryByText("Insiders")).toBeNull();
    expect(draws - mounted).toBe(0);
  });
});

describe("the header store", () => {
  it("lets only the header that is showing take itself down", () => {
    const store = createHeaderStore();
    const heard = jest.fn();
    store.subscribe(heard);
    const first = {};
    const second = {};
    const a = { node: "a", height: 60, solid: 52 };
    const b = { node: "b", height: 60, solid: 52 };
    store.set(first, a);
    expect(store.get()).toBe(a);
    // A new page's header replaces it; the old page leaving afterwards must not clear the new one.
    store.set(second, b);
    store.set(first, null);
    expect(store.get()).toBe(b);
    store.set(second, null);
    expect(store.get()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(3);
    // Handing over the same header again tells nobody.
    store.set(second, b);
    store.set(second, b);
    expect(heard).toHaveBeenCalledTimes(4);
  });
});

describe("on the web, a mouse wheel over the pinned header", () => {
  const platform = Platform.OS;
  afterEach(() => Object.defineProperty(Platform, "OS", { value: platform, configurable: true }));

  /** A header node that records its wheel listener, over a list that can scroll. */
  function page() {
    let listener: ((e: { clientX: number; clientY: number; deltaY: number }) => void) | null = null;
    const icon = { name: "icon" };
    const header = {
      addEventListener: jest.fn((_: string, l: typeof listener) => void (listener = l)),
      removeEventListener: jest.fn(() => void (listener = null)),
      contains: (el: unknown) => el === icon,
    };
    const screen = { scrollHeight: 800, clientHeight: 800, scrollTop: 0, parentElement: null, overflowY: "visible" };
    const list = { scrollHeight: 4000, clientHeight: 800, scrollTop: 120, parentElement: screen, overflowY: "auto" };
    const row = { scrollHeight: 70, clientHeight: 70, scrollTop: 0, parentElement: list, overflowY: "visible" };
    const doc = { elementsFromPoint: jest.fn(() => [icon, row, list, screen]) };
    const styleOf = (el: unknown) => ({ overflowY: (el as { overflowY: string }).overflowY });
    return { header, list, row, doc, styleOf, wheel: (deltaY: number) => listener?.({ clientX: 200, clientY: 30, deltaY }) };
  }

  it("moves the list underneath, wherever the pointer rests", () => {
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    const { header, list, doc, styleOf, wheel } = page();
    const stop = wheelThrough(header, doc, styleOf);
    expect(header.addEventListener).toHaveBeenCalledWith("wheel", expect.any(Function), { passive: true });
    wheel(90);
    // The header's own icon is skipped; the first thing under it that scrolls is the list.
    expect(doc.elementsFromPoint).toHaveBeenCalledWith(200, 30);
    expect(list.scrollTop).toBe(210);
    wheel(-60);
    expect(list.scrollTop).toBe(150);
    stop?.();
    expect(header.removeEventListener).toHaveBeenCalled();
    wheel(500);
    expect(list.scrollTop).toBe(150);
  });

  it("does nothing when there is nothing to scroll, and is not set up on a phone", () => {
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    const { header, row, styleOf, wheel } = page();
    row.parentElement = null as never;
    wheelThrough(header, { elementsFromPoint: () => [row] }, styleOf);
    expect(() => wheel(40)).not.toThrow();
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    const phone = page();
    expect(wheelThrough(phone.header, phone.doc, phone.styleOf)).toBeUndefined();
    expect(phone.header.addEventListener).not.toHaveBeenCalled();
    // No node, no document: nothing to do.
    expect(wheelThrough(null)).toBeUndefined();
  });
});

describe("the soft edge, by itself", () => {
  it("under the status bar: the clock's band is the page colour, then it fades out", async () => {
    await render(<StatusBarEdge />);
    const edge = screen.getByTestId("status-bar-edge", hidden);
    const style = flat(edge);
    expect(style).toMatchObject({ position: "absolute", top: 0, left: 0, right: 0, height: TOP + HEADER.tail, pointerEvents: "none" });
    // Opaque to the foot of the status bar (59 of 81 points), nothing at the end.
    const image = String(style.backgroundImage);
    expect(image).toMatch(/^linear-gradient\(to bottom, rgba\(14,13,11,1\) 0%, rgba\(14,13,11,1\) 72\.8%/);
    expect(image).toMatch(/rgba\(14,13,11,0\) 100%\)$/);
    expect(edge.props.importantForAccessibility).toBe("no-hide-descendants");
  });

  it("at the foot of a page it fades upwards, in whatever colour the page is", async () => {
    await render(<ScrollEdge side="bottom" height={100} solid={25} color="#FFFCF5" testID="edge" />);
    const style = flat(screen.getByTestId("edge", hidden));
    expect(style).toMatchObject({ bottom: 0, height: 100 });
    expect(String(style.backgroundImage)).toMatch(/^linear-gradient\(to top, rgba\(255,252,245,1\) 0%, rgba\(255,252,245,1\) 25%/);
    expect(softEdge("top", 40, 0, colors.background)).toEqual({ backgroundImage: expect.stringMatching(/^linear-gradient\(to bottom, /) });
  });
});
