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
