/**
 * Render counts for the search, bell and account buttons at the top of every tab. A tab's list
 * redraws its header whenever a page or a row's chart arrives; the buttons take nothing from it,
 * so they must not redraw with it, and the search sheet (a dozen queries, a sheet) is not built
 * until someone first opens it.
 */
import { act, fireEvent, render } from "@testing-library/react-native";
import { useState } from "react";
import { Text } from "react-native";

const mockCounts = { search: 0, bell: 0, searchOpen: 0 };
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
jest.mock("../hooks/useInbox", () => ({ useInboxUnread: () => (mockCounts.bell++, 0) }));
jest.mock("../hooks/useInsider", () => ({ useInsiderSearch: () => ({ data: [], isFetching: false }) }));
jest.mock("../hooks/useCongress", () => ({ useCongressSearch: () => ({ data: [], isFetching: false }) }));
jest.mock("../hooks/useFunds", () => ({ useFundSearch: () => ({ data: [], isFetching: false }) }));
jest.mock("../hooks/useStakes", () => ({ useStakeSearch: () => ({ data: [], isFetching: false }) }));
// The search sheet's first hook: one call per render of the sheet.
jest.mock("../hooks/useDiscover", () => ({
  useRecentSearches: (visible: boolean) => (mockCounts.search++, visible && mockCounts.searchOpen++, { recents: [], remember: jest.fn(), clear: jest.fn() }),
}));
jest.mock("../hooks/useWatchlist", () => ({ useWatchlist: () => ({ data: [] }), useAddToWatchlist: () => ({ mutateAsync: jest.fn(), isPending: false }) }));
jest.mock("@tanstack/react-query", () => ({
  ...jest.requireActual("@tanstack/react-query"),
  useQuery: () => ({ data: [], isFetching: false, isPending: false }),
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));

import { HeaderActions } from "../components/HeaderActions";

it("the header's buttons do not redraw with the list, and search is built on first open", async () => {
  let bump: () => void = () => {};
  function Tab() {
    const [n, setN] = useState(0);
    bump = () => setN((v) => v + 1);
    // As a list's header does: a new element on every render of the tab.
    return (
      <>
        <Text>{n}</Text>
        <HeaderActions />
      </>
    );
  }
  const view = await render(<Tab />);
  const mounted = { ...mockCounts };
  // A feed's pages, charts and live rows arriving: 30 redraws of the tab.
  for (let i = 0; i < 30; i++) await act(async () => bump());
  expect({ search: mockCounts.search - mounted.search, bell: mockCounts.bell - mounted.bell }).toEqual({ search: 0, bell: 0 });
  // Nothing of the search sheet exists until it is asked for.
  expect(mounted.search).toBe(0);

  await fireEvent.press(view.getByTestId("header-search"));
  expect(mockCounts.searchOpen).toBeGreaterThan(0);
});
