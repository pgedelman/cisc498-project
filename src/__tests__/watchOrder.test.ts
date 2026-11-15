import { applyWatchOrder, arrange, clampToGroup, daySummary, EMPTY_ORDER, moveId, parseWatchOrder, togglePinned } from "../lib/watchOrder";

const id = (x: string) => x;

describe("watchlist order on this device", () => {
  it("leaves the server's order alone when nothing was arranged", () => {
    expect(applyWatchOrder(["a", "b", "c"], id, EMPTY_ORDER)).toEqual(["a", "b", "c"]);
  });

  it("puts pinned companies first, then new additions, then the dragged order", () => {
    const prefs = { pinned: ["c"], order: ["b", "a"] };
    expect(applyWatchOrder(["new", "a", "b", "c"], id, prefs)).toEqual(["c", "new", "b", "a"]);
  });

  it("ignores saved ids that are no longer watched", () => {
    expect(applyWatchOrder(["a", "b"], id, { pinned: ["gone"], order: ["b", "gone", "a"] })).toEqual(["b", "a"]);
  });

  it("pins to the end of the pinned group and unpins to the top of the rest", () => {
    const shown = ["a", "b", "c"];
    const pinned = togglePinned({ pinned: ["a"], order: ["b", "c"] }, "c", shown);
    expect(pinned).toEqual({ pinned: ["a", "c"], order: ["b"] });
    expect(applyWatchOrder(shown, id, pinned)).toEqual(["a", "c", "b"]);
    const unpinned = togglePinned(pinned, "a", ["a", "c", "b"]);
    expect(applyWatchOrder(shown, id, unpinned)).toEqual(["c", "a", "b"]);
  });

  it("saves a dragged arrangement, keeping pins", () => {
    expect(arrange({ pinned: ["a", "b"], order: ["c", "d"] }, ["b", "a", "d", "c"])).toEqual({ pinned: ["b", "a"], order: ["d", "c"] });
  });

  it("keeps a dragged row inside its own group", () => {
    expect(clampToGroup(3, true, 2, 5)).toBe(1);
    expect(clampToGroup(0, false, 2, 5)).toBe(2);
    expect(clampToGroup(9, false, 2, 5)).toBe(4);
    expect(moveId(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
  });

  it("reads storage safely", () => {
    expect(parseWatchOrder(null)).toEqual(EMPTY_ORDER);
    expect(parseWatchOrder("{bad")).toEqual(EMPTY_ORDER);
    expect(parseWatchOrder('{"pinned":["a","a",3],"order":"x"}')).toEqual({ pinned: ["a"], order: [] });
  });
});

describe("daySummary", () => {
  it("counts what rose and fell and averages the moves", () => {
    const s = daySummary([0.0008, -0.0076, 0.0305, -0.005, null]);
    expect(s).toMatchObject({ up: 2, down: 2, flat: 0 });
    expect(s!.average).toBeCloseTo(0.004675, 6);
  });
  it("counts an unchanged close as flat and says nothing without prices", () => {
    expect(daySummary([0, 0.01])).toMatchObject({ up: 1, down: 0, flat: 1 });
    expect(daySummary([null, undefined])).toBeNull();
  });
});
