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
  };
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
