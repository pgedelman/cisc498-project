/* global jest */
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("@react-native-community/netinfo", () => require("@react-native-community/netinfo/jest/netinfo-mock.js"));

// Skia needs its native module; tests render the chart components as empty views.
jest.mock("./src/components/Charts", () => {
  const { View } = require("react-native");
  return {
    trendColor: () => "#30D158",
    Sparkline: () => require("react").createElement(View, { testID: "sparkline" }),
    PriceChart: () => require("react").createElement(View, { testID: "price-chart" }),
    StoryChart: () => require("react").createElement(View, { testID: "story-chart" }),
  };
});

// Logos are read with Skia on a phone (src/lib/logoPixels.ts); in tests nothing is read and every logo is drawn whole.
jest.mock("./src/lib/logoPixels", () => ({ readLogoPixels: null }));

// The ring around a fund's logo: drawn by Skia on a phone; in tests only what it frames.
jest.mock("./src/components/MiniDonut", () => {
  const { View } = require("react-native");
  return { MiniDonut: ({ children }) => require("react").createElement(View, { testID: "mini-donut" }, children) };
});

// The same for the two gradient fills (the glow on Today, the pass of light on a notable row).
jest.mock("./src/components/GradientFill", () => {
  const { View } = require("react-native");
  return {
    RadialFill: () => require("react").createElement(View, { testID: "radial-fill" }),
    BandFill: () => require("react").createElement(View, { testID: "band-fill" }),
  };
});

// And for the welcome's logo, which Skia draws.
jest.mock("./src/components/LogoReveal", () => {
  const { View } = require("react-native");
  return {
    LOGO_MARK: 156,
    LOGO_REVEAL_HEIGHT: 332,
    LOGO_REVEAL_MS: 2600,
    LOGO_BEATS: { outline: [0, 0.34], fill: [0.26, 0.42], pulse: [0.4, 0.76], dot: [0.55, 0.68], bloom: [0.56, 0.96], name: [0.68, 0.9], line: [0.76, 0.96], actions: [0.6, 0.86] },
    LogoReveal: () => require("react").createElement(View, { testID: "logo-reveal" }),
  };
});

// expo-notifications (SDK 58) subscribes a default foreground handler when it is imported, and the
// app replaces it with setNotificationHandler. jest-expo's generic native-module mock answers
// addListener with a promise rather than an EventSubscription, so the replacement's `.remove()`
// would throw. Give the handler module listeners that return a real subscription shape.
jest.mock("expo-notifications/build/NotificationsHandlerModule", () => ({
  __esModule: true,
  default: {
    addListener: jest.fn(() => ({ remove: jest.fn() })),
    removeListeners: jest.fn(),
    handleNotificationAsync: jest.fn(async () => {}),
  },
}));

// The worklets/Reanimated jest resolver runs react-native-worklets' web build, so Gesture Handler 3
// has to bind its UI runtime the way it does on web (a no-op) instead of asking worklets for the
// native UI runtime holder, which the web build does not have.
// (Gesture Handler's own jestSetup.js mocks both its src and lib/module copies the same way.)
jest.mock("react-native-gesture-handler/src/handlers/gestures/installUIRuntimeBindings", () =>
  jest.requireActual("react-native-gesture-handler/src/handlers/gestures/installUIRuntimeBindings.web"),
);
jest.mock("react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings", () =>
  jest.requireActual("react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings.web"),
);

// Liquid Glass is an iOS 26 system material. Tests run as if on a phone without it, so the
// floating tab bar is the app's own frosted fill; a test of the glass path mocks this itself.
jest.mock("expo-glass-effect", () => ({
  GlassView: "GlassView",
  isLiquidGlassAvailable: () => false,
  isGlassEffectAPIAvailable: () => false,
}));
