/**
 * Interactive Victory Native (Skia) bar chart of monthly insider buying vs.
 * selling: discretionary open-market buys (green) and sales (red), plus routine
 * 10b5-1 plan and tax sales (grey). Press and drag to inspect a month.
 */

import { useFont } from "@shopify/react-native-skia";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAnimatedReaction } from "react-native-reanimated";
import { BarGroup, CartesianChart, useChartPressState } from "victory-native";
import { scheduleOnRN } from "react-native-worklets";
import type { ActivityPoint } from "../lib/api";
import { formatCompactCurrency } from "../lib/format";
import { radius, colors, spacing, themed } from "../theme";
import { AppText } from "./AppText";

export type ChartMetric = "value" | "count";

/** The palette's neutral at half strength: routine sales stay visible without competing with real trades, and are never red. */
const routineColor = () => `${colors.neutral}80`;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const axisFont = require("../../assets/fonts/GeistMono-Regular.ttf");

interface Props {
  data: ActivityPoint[];
  metric: ChartMetric;
  height?: number;
}

export function BuySellChart({ data, metric, height = 220 }: Props) {
  const font = useFont(axisFont, 10);
  const [selected, setSelected] = useState<number | null>(null);

  const chartData = useMemo(
    () =>
      data.map((d) => ({
        label: d.label,
        buys: metric === "value" ? d.buys : d.buyCount,
        sells: metric === "value" ? d.sells : d.sellCount,
        routine: metric === "value" ? d.routineSells : d.routineSellCount,
      })),
    [data, metric],
  );

  const { state } = useChartPressState({ x: "", y: { buys: 0, sells: 0, routine: 0 } });
  useAnimatedReaction(
    () => (state.isActive.value ? state.matchedIndex.value : -1),
    (index, previous) => {
      if (index !== previous) scheduleOnRN(setSelected, index >= 0 ? index : null);
    },
  );

  const format = (v: number) => (metric === "value" ? formatCompactCurrency(v) : `${Math.round(v)}`);
  const totals = chartData.reduce(
    (acc, d) => ({ buys: acc.buys + d.buys, sells: acc.sells + d.sells, routine: acc.routine + d.routine }),
    { buys: 0, sells: 0, routine: 0 },
  );
  const focus = selected !== null ? chartData[selected] : undefined;
  const hasActivity = totals.buys > 0 || totals.sells > 0 || totals.routine > 0;

  return (
    <View>
      <View style={styles.summary}>
        <AppText variant="caption">{focus ? `${focus.label} (press & drag)` : `Last ${data.length} months`}</AppText>
        <View style={styles.legendRow}>
          <LegendFigure color={colors.buy} label="Buys" value={format(focus ? focus.buys : totals.buys)} />
          <LegendFigure color={colors.sell} label="Sells" value={format(focus ? focus.sells : totals.sells)} />
          <LegendFigure color={routineColor()} label="Planned & tax sales" value={format(focus ? focus.routine : totals.routine)} />
        </View>
      </View>

      <View accessible
        style={{ height }}
        accessibilityLabel={`Insider buys ${format(totals.buys)}, sells ${format(totals.sells)} and planned or tax sales ${
          format(totals.routine)
        } over ${data.length} months`}
      >
        {hasActivity ? (
          <CartesianChart
            data={chartData}
            xKey="label"
            yKeys={["buys", "sells", "routine"]}
            chartPressState={state}
            domain={{ y: [0] }}
            domainPadding={{ left: 16, right: 16, top: 20 }}
            // The house chart style: no gridlines and no axis rules, the months and three values in the mono face.
            xAxis={{ font, labelColor: colors.textMuted, lineColor: "transparent", tickCount: chartData.length, labelOffset: 6 }}
            frame={{ lineColor: "transparent" }}
            yAxis={[
              {
                font,
                labelColor: colors.textMuted,
                lineColor: colors.border,
                lineWidth: StyleSheet.hairlineWidth,
                tickCount: 3,
                formatYLabel: (v: number) => format(v),
              },
            ]}
          >
            {({ points, chartBounds }) => (
              <BarGroup
                chartBounds={chartBounds}
                betweenGroupPadding={0.22}
                withinGroupPadding={0.06}
                roundedCorners={{ topLeft: 2, topRight: 2 }}
              >
                <BarGroup.Bar points={points.buys} color={colors.buy} animate={{ type: "timing", duration: 450 }} />
                <BarGroup.Bar points={points.sells} color={colors.sell} animate={{ type: "timing", duration: 450 }} />
                <BarGroup.Bar points={points.routine} color={routineColor()} animate={{ type: "timing", duration: 450 }} />
              </BarGroup>
            )}
          </CartesianChart>
        ) : (
          <View style={styles.empty}>
            <AppText variant="caption">No insider buys or sells in this period.</AppText>
          </View>
        )}
      </View>
    </View>
  );
}

/** One series in the key: its swatch and name, then its total in the mono face. */
function LegendFigure({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <AppText variant="caption">{label}</AppText>
      <AppText variant="figure" tabular>{value}</AppText>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  summary: { gap: 6, marginBottom: spacing.md },
  legendRow: { flexDirection: "row", columnGap: spacing.lg, rowGap: 4, flexWrap: "wrap" },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 8, height: 8, borderRadius: 4 },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    // A well: one step below the page, where a dashed outline used to be.
    backgroundColor: colors.surfaceRecessed,
  },
}));
