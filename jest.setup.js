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
    HeroBackdrop: () => require("react").createElement(View, { testID: "hero-backdrop" }),
    Sparkline: () => require("react").createElement(View, { testID: "sparkline" }),
    PriceChart: () => require("react").createElement(View, { testID: "price-chart" }),
  };
});
