import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  addGuestWatch,
  GUEST_WATCH_MAX,
  guestRowId,
  isGuestRowId,
  parseGuestWatchlist,
  readGuestWatchlist,
  removeGuestWatch,
  withGuestWatch,
  withoutGuestWatch,
} from "../lib/guestWatchlist";

const mockAdd = jest.fn();
jest.mock("../lib/api", () => ({
  ...jest.requireActual("../lib/api"),
  addToWatchlist: (...a: unknown[]) => mockAdd(...a),
}));

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe("the guest watchlist", () => {
  it("reads stored text safely: bad entries and repeats dropped, newest first", () => {
    expect(parseGuestWatchlist(null)).toEqual([]);
    expect(parseGuestWatchlist("not json")).toEqual([]);
    expect(parseGuestWatchlist('{"a":1}')).toEqual([]);
    const raw = JSON.stringify([
      { company_id: "a", created_at: "2026-11-01T00:00:00.000Z" },
      { company_id: "b", created_at: "2026-11-03T00:00:00.000Z" },
      { company_id: "a", created_at: "2026-11-05T00:00:00.000Z" },
      { company_id: 7 },
      null,
    ]);
    expect(parseGuestWatchlist(raw).map((w) => w.company_id)).toEqual(["b", "a"]);
  });

  it("adds once, removes, and never grows past the cap", () => {
    const one = withGuestWatch([], "a", new Date("2026-11-14T00:00:00Z"));
    expect(one).toEqual([{ company_id: "a", created_at: "2026-11-14T00:00:00.000Z" }]);
    expect(withGuestWatch(one, "a")).toBe(one);
    expect(withoutGuestWatch(one, "a")).toEqual([]);
    let list = one;
    for (let i = 0; i < GUEST_WATCH_MAX + 5; i++) list = withGuestWatch(list, `c${i}`);
    expect(list).toHaveLength(GUEST_WATCH_MAX);
  });

  it("keeps the list on the phone", async () => {
    await addGuestWatch("a");
    await addGuestWatch("b");
    await addGuestWatch("a");
    expect((await readGuestWatchlist()).map((w) => w.company_id).sort()).toEqual(["a", "b"]);
    await removeGuestWatch("a");
    expect((await readGuestWatchlist()).map((w) => w.company_id)).toEqual(["b"]);
  });

  it("marks its rows so they are never mistaken for database rows", () => {
    expect(isGuestRowId(guestRowId("abc"))).toBe(true);
    expect(isGuestRowId("3f2b0c1e-0000-4000-8000-000000000001")).toBe(false);
  });
});

describe("signing in with a guest watchlist", () => {
  const { moveGuestWatchlist } = require("../store/authStore");

  it("moves every company into the account and forgets the guest list", async () => {
    await addGuestWatch("a");
    await addGuestWatch("b");
    mockAdd.mockResolvedValue(undefined);
    expect(await moveGuestWatchlist()).toBe(2);
    expect(mockAdd.mock.calls.map((c) => c[0]).sort()).toEqual(["a", "b"]);
    expect(await readGuestWatchlist()).toEqual([]);
  });

  it("keeps a company that could not be saved, for the next sign-in", async () => {
    await addGuestWatch("a");
    await addGuestWatch("b");
    mockAdd.mockImplementation((id: string) => (id === "b" ? Promise.reject(new Error("offline")) : Promise.resolve()));
    expect(await moveGuestWatchlist()).toBe(1);
    expect((await readGuestWatchlist()).map((w) => w.company_id)).toEqual(["b"]);
  });

  it("does nothing when there is no guest list", async () => {
    expect(await moveGuestWatchlist()).toBe(0);
    expect(mockAdd).not.toHaveBeenCalled();
  });
});
