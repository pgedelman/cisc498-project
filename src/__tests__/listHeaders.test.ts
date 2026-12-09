import { renderHook } from "@testing-library/react-native";
import { useBound } from "../hooks/useBound";
import { filedHeaders } from "../screens/CongressScreen";
import { dayHeaders } from "../screens/FeedScreen";

const now = new Date(2026, 10, 14, 15, 0).getTime();
const at = (day: number, hour = 12) => new Date(2026, 10, day, hour).toISOString();

describe("dayHeaders", () => {
  it("labels only the first row of each day", () => {
    const rows = [
      { id: "a", filing_date: at(14, 9) },
      { id: "b", filing_date: at(14, 8) },
      { id: "c", filing_date: at(13) },
      { id: "d", filing_date: at(13, 1) },
      { id: "e", filing_date: at(9) },
    ];
    const headers = dayHeaders(rows, now);
    expect([...headers.keys()]).toEqual(["a", "c", "e"]);
    expect(headers.get("a")).toBe("Today");
    expect(headers.get("c")).toBe("Yesterday");
    expect(headers.get("e")).toBe("Mon, Nov 9");
  });

  it("is empty for an empty list", () => {
    expect(dayHeaders([], now).size).toBe(0);
  });
});

describe("filedHeaders", () => {
  it("labels the first report of each day by the day it was filed", () => {
    const headers = filedHeaders(
      [
        { id: "a", filed_date: "2026-11-14" },
        { id: "b", filed_date: "2026-11-12" },
        { id: "c", filed_date: "2026-11-12" },
      ],
      now,
    );
    expect([...headers.entries()]).toEqual([["a", "Filed today"], ["b", "Filed Thu, Nov 12"]]);
  });
});

describe("useBound", () => {
  it("hands a row the same function while its item and handler are the same", async () => {
    const handler = jest.fn();
    const item = { id: 1 };
    const { result, rerender } = await renderHook(({ i, h }: { i: { id: number }; h: typeof handler | null }) => useBound(i, h), { initialProps: { i: item, h: handler as typeof handler | null } });
    const first = result.current;
    await rerender({ i: item, h: handler });
    expect(result.current).toBe(first);
    first?.();
    expect(handler).toHaveBeenCalledWith(item);
    await rerender({ i: { id: 2 }, h: handler });
    expect(result.current).not.toBe(first);
    await rerender({ i: item, h: null });
    expect(result.current).toBeUndefined();
  });
});
