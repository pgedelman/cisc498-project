/** "Insiders bought recently" on a fund page: the answer belongs to the companies asked about. */
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const mockFetchRecentBuyers = jest.fn(async (ids: string[], _days?: number) =>
  ids.filter((id) => id.startsWith("b")).map((id, i) => ({ id: `t${i}`, company_id: id, insider_cik: `c${i}`, reporting_owner_name: "X" })),
);
jest.mock("../lib/api", () => ({
  ...jest.requireActual("../lib/api"),
  fetchRecentBuyers: (ids: string[], days: number) => mockFetchRecentBuyers(ids, days),
}));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));

import { useInsiderBuyers } from "../hooks/useFunds";

const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

it("asks again for another set of companies of the same size", async () => {
  const first = ["a1", "a2"];
  const second = ["b1", "b2"];
  const view = await renderHook(({ ids }: { ids: string[] }) => useInsiderBuyers("fund", "2026-09-30", ids), { wrapper, initialProps: { ids: first } });
  await waitFor(() => expect(mockFetchRecentBuyers).toHaveBeenCalledTimes(1));
  await act(async () => view.rerender({ ids: second }));
  await waitFor(() => expect(view.result.current.get("b1")).toBe(1));
  expect(view.result.current.get("b2")).toBe(1);
  view.unmount();
});

it("checks the largest positions, in the order given, when there are more than 80", async () => {
  mockFetchRecentBuyers.mockClear();
  const ids = Array.from({ length: 120 }, (_, i) => `z${String(119 - i).padStart(3, "0")}`); // largest first, names descending
  const view = await renderHook(() => useInsiderBuyers("fund2", "2026-09-30", ids), { wrapper });
  await waitFor(() => expect(mockFetchRecentBuyers).toHaveBeenCalledTimes(1));
  expect(mockFetchRecentBuyers.mock.calls[0][0]).toEqual(ids.slice(0, 80));
  await waitFor(() => expect(client.isFetching()).toBe(0));
  view.unmount();
});

afterAll(() => client.clear());
