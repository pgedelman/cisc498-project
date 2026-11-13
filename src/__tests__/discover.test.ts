import { addRecent, firstRunAction, parseRecents, pickSuggestions, RECENT_MAX, shouldOfferFirstRun } from "../lib/discover";

const company = (id: string) => ({ id, ticker: id.toUpperCase(), company_name: `${id} Inc` });

describe("recent searches", () => {
  it("puts the latest first, without repeats, and stays short", () => {
    let list: import("../lib/discover").RecentCompany[] = [company("a"), company("b")];
    list = addRecent(list, company("b"));
    expect(list.map((c) => c.id)).toEqual(["b", "a"]);
    for (const id of ["c", "d", "e", "f", "g"]) list = addRecent(list, company(id));
    expect(list).toHaveLength(RECENT_MAX);
    expect(list[0].id).toBe("g");
    expect(list.some((c) => c.id === "a")).toBe(false);
  });
  it("reads storage safely", () => {
    expect(parseRecents(null)).toEqual([]);
    expect(parseRecents("{")).toEqual([]);
    expect(parseRecents('[{"id":"a","ticker":"A","company_name":"A Inc"},{"id":1},null]')).toEqual([{ id: "a", ticker: "A", company_name: "A Inc", logo_url: null }]);
  });
});

describe("suggestions", () => {
  it("offers the most bought, leaving out what is already shown or watched", () => {
    const leaders = ["a", "b", "c", "d", "e"].map((company_id) => ({ company_id }));
    expect(pickSuggestions(leaders, ["b"], 3).map((r) => r.company_id)).toEqual(["a", "c", "d"]);
    expect(pickSuggestions([], [], 3)).toEqual([]);
  });
});

describe("first run", () => {
  it("is offered once, only to someone who follows nothing", () => {
    expect(shouldOfferFirstRun({ watchlistLoaded: true, watching: 0, offered: false })).toBe(true);
    expect(shouldOfferFirstRun({ watchlistLoaded: true, watching: 0, offered: true })).toBe(false);
    expect(shouldOfferFirstRun({ watchlistLoaded: true, watching: 2, offered: false })).toBe(false);
  });
  it("waits for the watchlist and for storage, so existing users are never interrupted", () => {
    expect(shouldOfferFirstRun({ watchlistLoaded: false, watching: 0, offered: false })).toBe(false);
    expect(shouldOfferFirstRun({ watchlistLoaded: true, watching: 0, offered: null })).toBe(false);
  });
  it("words the action by how many are picked", () => {
    expect(firstRunAction(0)).toBe("Choose up to 3");
    expect(firstRunAction(1)).toBe("Follow 1 company");
    expect(firstRunAction(3)).toBe("Follow 3 companies");
  });
});
