/** The inbox screen and the bell: states, unread marks, taps. */
import { fireEvent, render } from "@testing-library/react-native";
import type { InboxItem } from "../lib/inbox";

const mockNavigate = jest.fn();
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
  useFocusEffect: (fn: () => void | (() => void)) => {
    const React = require("react");
    React.useEffect(fn, [fn]);
  },
}));
jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});

const NOW = Date.now();
const item = (over: Partial<InboxItem>): InboxItem => ({
  id: "trade:1", kind: "buy", at: NOW - 3_600_000, day: new Date(NOW).toISOString().slice(0, 10), dayOnly: false,
  companyId: "c1", ticker: "GME", logoUrl: null, text: "CEO Ryan Cohen bought $22.8M of GME", tone: "buy",
  target: { screen: "company", companyId: "c1", ticker: "GME", highlightAccession: "0001767470-26-000010" }, ...over,
});
let mockInbox: Record<string, unknown> = {};
const mockMarkSeen = jest.fn();
jest.mock("../hooks/useInbox", () => ({ useInbox: () => mockInbox, useInboxUnread: () => (mockInbox.unread as number) ?? 0 }));
jest.mock("../store/inboxStore", () => ({ useInboxStore: (pick: (s: unknown) => unknown) => pick({ markSeen: mockMarkSeen }) }));
jest.mock("../components/TickerSearchModal", () => ({ TickerSearchModal: () => null }));

const query = (over = {}) => ({ isPending: false, isPaused: false, isError: false, refetch: jest.fn(), ...over });

beforeEach(() => {
  mockNavigate.mockClear();
  mockMarkSeen.mockClear();
});

it("asks for a watchlist when there is none", async () => {
  mockInbox = { items: [], unread: 0, seen: null, owner: "guest", companies: [], watchlist: { isPending: false }, query: query() };
  const { InboxScreen } = require("../screens/InboxScreen");
  const view = await render(<InboxScreen />);
  expect(view.getByText("Watch a company and its news lands here.")).toBeTruthy();
  // A faded preview of what it will hold, said to be an example (made-up companies, nothing tappable).
  expect(view.getByLabelText(/^Example, not real data: an insider buy, a cluster buy and a set of results/)).toBeTruthy();
  await fireEvent.press(view.getByText("Open the Watchlist"));
  expect(mockNavigate).toHaveBeenCalledWith("MainTabs", { screen: "Watchlist" });
  view.unmount();
});

it("marks what is new, opens the trade, and counts it seen", async () => {
  const items = [item({}), item({ id: "earnings:c1:2026-3", kind: "earnings", dayOnly: true, at: NOW - 86_400_000 * 2, day: new Date(NOW - 86_400_000 * 2).toISOString().slice(0, 10), text: "GME reported Q3 earnings", tone: "neutral", target: { screen: "company", companyId: "c1", ticker: "GME", highlight: "earnings" } })];
  mockInbox = { items, unread: 1, seen: { at: NOW - 7_200_000, ids: [] }, owner: "guest", companies: [{ id: "c1", ticker: "GME" }], watchlist: { isPending: false }, query: query() };
  const { InboxScreen } = require("../screens/InboxScreen");
  const view = await render(<InboxScreen />);
  const row = await view.findByLabelText(/^New\. CEO Ryan Cohen bought \$22\.8M of GME\. Insider buy/);
  expect(view.getAllByTestId("inbox-unread")).toHaveLength(1);
  expect(mockMarkSeen).toHaveBeenCalledWith("guest", { at: expect.any(Number), ids: ["earnings:c1:2026-3"] });
  await fireEvent.press(row);
  expect(mockNavigate).toHaveBeenCalledWith("CompanyDetail", { companyId: "c1", ticker: "GME", highlightAccession: "0001767470-26-000010", highlight: undefined });
  view.unmount();
});

it("puts the count on the bell in every tab's header", async () => {
  mockInbox = { unread: 12 };
  const { HeaderActions } = require("../components/HeaderActions");
  const view = await render(<HeaderActions />);
  expect(await view.findByLabelText(/^Inbox, 12 new$/)).toBeTruthy();
  expect(view.getByText("9+")).toBeTruthy();
  await fireEvent.press(view.getByLabelText(/^Inbox, 12 new$/));
  expect(mockNavigate).toHaveBeenCalledWith("Inbox");
  view.unmount();
});
