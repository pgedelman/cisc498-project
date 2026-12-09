import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { FadeScroll, SnapItem } from "../components/FadeScroll";
import { revealOffset } from "../components/SegmentedControl";

// The Insiders tabs on a 390pt phone: five labels, 24pt apart, a 24pt gutter and a 32pt fade.
const tabs = { live: { x: 0, w: 76 }, leaders: { x: 100, w: 90 }, congress: { x: 214, w: 70 }, funds: { x: 308, w: 42 }, stakes: { x: 374, w: 48 } };
const starts = Object.values(tabs).map((t) => t.x);
const view = { width: 390, inset: 24, fade: 32, room: 422 + 48 - 390 };

describe("tabs that scroll", () => {
  it("leave a tab that is already in full view where it is: no row slid to centre it", () => {
    expect(revealOffset(tabs.congress, 0, view, starts)).toEqual({ to: 0, extra: 0 });
    expect(revealOffset(tabs.live, 0, view, starts)).toEqual({ to: 0, extra: 0 });
  });

  it("bring a tab that is cut off into full view, resting on a tab's start, never mid-word", () => {
    // Stakes: the row rests with Leaderboard at the gutter ("Live trades" gone, not left as "es"), with a little room after Stakes.
    const stakes = revealOffset(tabs.stakes, 0, view, starts);
    expect(stakes.to).toBe(tabs.leaders.x);
    expect(stakes.extra).toBe(tabs.leaders.x - view.room);
    expect(starts).toContain(stakes.to);
    // From there, going back to the first tab returns to the start.
    expect(revealOffset(tabs.live, stakes.to, view, starts).to).toBe(0);
    // Funds sits under the fade at the start: it is brought out of it, onto a tab's start.
    const funds = revealOffset(tabs.funds, 0, view, starts);
    expect(starts).toContain(funds.to);
    expect(funds.to).toBeGreaterThan(0);
  });
});

describe("a row that scrolls sideways", () => {
  it("draws no fade while its content fits", async () => {
    await render(
      <FadeScroll inset={24}>
        <SnapItem id="a"><Text>All</Text></SnapItem>
      </FadeScroll>,
    );
    expect(screen.queryByTestId("fade-left")).toBeNull();
    expect(screen.queryByTestId("fade-right")).toBeNull();
  });
});
