/**
 * Opening the app signed in, with the access token past its hour (most opens): Supabase refreshes
 * it over the network before its own restore answers, and offline it keeps retrying for some 25
 * seconds. The app must not wait on that: the session saved on the phone opens it at once.
 */
const SESSION = {
  access_token: "a",
  refresh_token: "r",
  expires_at: Math.floor(Date.now() / 1000) - 3600,
  token_type: "bearer",
  user: { id: "user-1", email: "alex@example.com" },
};
let mockStored: string | null = null;
let mockRefresh: Promise<{ data: { session: unknown }; error: null }>;
let mockFinishRefresh: (session: unknown) => void = () => {};

jest.mock("../lib/secureStorage", () => ({ secureAuthStorage: { getItem: async () => mockStored, setItem: async () => {}, removeItem: async () => {} } }));
jest.mock("../lib/notifications", () => ({ clearPushToken: jest.fn() }));
jest.mock("../lib/api", () => ({ addToWatchlist: jest.fn(), queryKeys: { watchlists: ["watchlists"] } }));
jest.mock("../lib/queryClient", () => ({ clearQueryCache: jest.fn(async () => {}), queryClient: { invalidateQueries: jest.fn() } }));
jest.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      storageKey: "sb-test-auth-token",
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: () => mockRefresh,
    },
  },
}));

const flush = () => new Promise((r) => setTimeout(r, 0));

function freshStore() {
  let store!: typeof import("../store/authStore");
  jest.isolateModules(() => {
    store = require("../store/authStore");
  });
  return store.useAuthStore;
}

beforeEach(() => {
  mockRefresh = new Promise((resolve) => {
    mockFinishRefresh = (session) => resolve({ data: { session }, error: null });
  });
});

it("opens on the saved session while the token refresh is still out", async () => {
  mockStored = JSON.stringify(SESSION);
  const useAuthStore = freshStore();
  void useAuthStore.getState().initialize();
  await flush();
  // Before: still false here, and until the refresh answered (25 s offline).
  expect(useAuthStore.getState().initialized).toBe(true);
  expect(useAuthStore.getState().user?.id).toBe("user-1");

  // The refresh lands: the fresh session replaces the saved one.
  mockFinishRefresh({ ...SESSION, access_token: "fresh" });
  await flush();
  expect(useAuthStore.getState().session?.access_token).toBe("fresh");
});

it("ends signed out when the refresh is refused", async () => {
  mockStored = JSON.stringify(SESSION);
  const useAuthStore = freshStore();
  void useAuthStore.getState().initialize();
  await flush();
  mockFinishRefresh(null);
  await flush();
  expect(useAuthStore.getState().session).toBeNull();
  expect(useAuthStore.getState().initialized).toBe(true);
});

it("waits for Supabase when nothing usable is saved", async () => {
  for (const stored of [null, "not json", JSON.stringify({ ...SESSION, user: {} })]) {
    mockStored = stored;
    const useAuthStore = freshStore();
    void useAuthStore.getState().initialize();
    await flush();
    expect(useAuthStore.getState().initialized).toBe(false);
    mockFinishRefresh(null);
    await flush();
    expect(useAuthStore.getState().initialized).toBe(true);
    expect(useAuthStore.getState().session).toBeNull();
    mockRefresh = new Promise((resolve) => {
      mockFinishRefresh = (session) => resolve({ data: { session }, error: null });
    });
  }
});
