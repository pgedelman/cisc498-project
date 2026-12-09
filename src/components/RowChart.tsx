import { memo, useMemo } from "react";
import { View } from "react-native";
import { indexOnOrAfter, type Sparkline as SparkData } from "../lib/prices";
import { colors } from "../theme";
import { type ChartMarker, Sparkline } from "./Charts";

export const ROW_CHART_W = 76;
export const ROW_CHART_H = 30;
/** The chart on a two-line feed row: under the amount, no taller than the row's second line. */
export const ROW_CHART_SMALL = { width: 52, height: 18 } as const;

export interface RowMark {
  /** YYYY-MM-DD of the trade. */
  day: string;
  kind: "buy" | "sell";
}

/**
 * Where trades sit on a row's line. A trade older than the line's first day
 * is left off; one newer than its last close sits on the last close.
 */
export function rowMarkers(days: string[], marks: RowMark[]): ChartMarker[] {
  if (days.length === 0) return [];
  const seen = new Set<number>();
  const out: ChartMarker[] = [];
  for (const mark of marks) {
    if (mark.day < days[0]) continue;
    const at = indexOnOrAfter(days, mark.day);
    const index = at < 0 ? days.length - 1 : at;
    if (seen.has(index)) continue;
    seen.add(index);
    out.push({ index, kind: mark.kind });
  }
  return out;
}

/**
 * The small chart in a feed row: the stock's last three months in grey with
 * the trade as a green or red dot, so one can see whether it was bought on a
 * dip or sold at a peak. Keeps its space while the line loads, so the row
 * never changes height. A two-line row draws it small (`ROW_CHART_SMALL`).
 */
function RowChartComponent({ line, marks, width = ROW_CHART_W, height = ROW_CHART_H }: { line: SparkData | null | undefined; marks: RowMark[]; width?: number; height?: number }) {
  const markers = useMemo(() => (line ? rowMarkers(line.days, marks) : []), [line, marks]);
  return (
    <View style={{ width, height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="row-chart">
      {line && line.closes.length >= 2 ? (
        <Sparkline values={line.closes} width={width} height={height} color={colors.textFaint} markers={markers} strokeWidth={1.25} />
      ) : null}
    </View>
  );
}

export const RowChart = memo(
  RowChartComponent,
  (a, b) =>
    a.line === b.line &&
    a.width === b.width &&
    a.height === b.height &&
    a.marks.length === b.marks.length &&
    a.marks.every((m, i) => m.day === b.marks[i].day && m.kind === b.marks[i].kind),
);
