import { useHeaderSpace } from "./Frosted";
/**
 * Loading placeholders shaped like what they stand in for, so a screen keeps
 * its layout while it loads: a shelf of tiles, the earnings list, the
 * calendar's wall of logos, a filing row, the company page, a report.
 * (List rows and leads have theirs in ui.tsx and Lead.tsx.)
 */

import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { card, avatarGap, avatarSize, colors, gutter, sectionGap, spacing, themed } from "../theme";
import { Skeleton } from "./ui";

const busy = { accessibilityLabel: "Loading", accessibilityRole: "progressbar" } as const;

/** Home's shelf of notable trades: three tiles the size of the real ones. */
export function TileShelfSkeleton() {
  return (
    <View style={styles.shelf} {...busy}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={styles.tile}>
          <View style={styles.tileTop}>
            <Skeleton width={26} height={26} radius={13} />
            <Skeleton width={44} height={12} />
          </View>
          <Skeleton width={92} height={28} radius={8} style={styles.tileAmount} />
          <Skeleton width={104} height={11} />
          <Skeleton width={62} height={11} style={styles.tileLine} />
        </View>
      ))}
    </View>
  );
}

/** Earnings rows under a day heading. */
export function EarningsListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <View {...busy}>
      <View style={styles.dayHeading}>
        <Skeleton width={128} height={20} radius={6} />
        <Skeleton width={58} height={12} />
      </View>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          <Skeleton width={avatarSize} height={avatarSize} radius={avatarSize / 2} />
          <View style={styles.rowText}>
            <Skeleton width={i % 2 ? 96 : 64} height={14} />
            <Skeleton width={i % 2 ? 140 : 168} height={12} />
          </View>
          <View style={styles.rowRight}>
            <Skeleton width={48} height={14} />
            <Skeleton width={56} height={10} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** The calendar sheet: two days of logo tiles, five across. */
export function CalendarSkeleton() {
  const { width } = useWindowDimensions();
  const size = Math.floor((Math.min(width, 560) - gutter * 2 - 10 * 4) / 5);
  return (
    <View {...busy}>
      {[7, 4].map((count, day) => (
        <View key={day} style={[styles.calendarDay, day > 0 && styles.calendarRule]}>
          <View style={styles.calendarHead}>
            <Skeleton width={110} height={24} radius={7} />
            <Skeleton width={70} height={11} />
          </View>
          <View style={styles.grid}>
            {Array.from({ length: count }, (_, i) => (
              <View key={i} style={{ width: size }}>
                <Skeleton width={size} height={size} radius={14} />
                <Skeleton width={Math.round(size * 0.6)} height={10} style={styles.gridLabel} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

/** Rows of the Filings list: logo, a meta line, two lines of headline, the facts. */
export function ReportRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View {...busy}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[styles.reportRow, i > 0 && styles.reportRule]}>
          <Skeleton width={avatarSize} height={avatarSize} radius={avatarSize / 2} />
          <View style={styles.reportBody}>
            <View style={styles.reportMeta}>
              <Skeleton width={44} height={14} />
              <Skeleton width={36} height={14} radius={6} />
              <Skeleton width={58} height={12} />
            </View>
            <Skeleton width="96%" height={16} />
            <Skeleton width={i % 2 ? "58%" : "74%"} height={16} />
            <Skeleton width={150} height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Rows without a logo: a company's own trades. */
export function PlainRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View {...busy}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          <View style={styles.rowText}>
            <Skeleton width={i % 2 ? 150 : 124} height={14} />
            <Skeleton width={i % 2 ? 190 : 220} height={12} />
          </View>
          <View style={styles.rowRight}>
            <Skeleton width={58} height={14} />
            <Skeleton width={64} height={10} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** A chart that has not arrived: a band the height of the chart. */
export function ChartSkeleton({ height = 200, inset = false }: { height?: number; inset?: boolean }) {
  return (
    <View style={inset ? styles.inset : undefined} {...busy}>
      <Skeleton width="100%" height={height} radius={inset ? 12 : 0} />
    </View>
  );
}

/** The company page before the company has loaded: name, price, move, the insider sentence, chart, range pills, stats. */
export function CompanySkeleton({ identity }: { /** The page's logo slot, drawn where the loaded page has it. */ identity?: ReactNode }) {
  // A pushed page: under a frosted header (an iPhone) it starts below it, as the loaded page does.
  const headerSpace = useHeaderSpace();
  return (
    <View style={[styles.page, { paddingTop: headerSpace }]} {...busy}>
      <View style={identityRow}>
        {identity}
        <View style={styles.masthead}>
          <Skeleton width={identity ? 190 : 220} height={20} radius={7} />
          <Skeleton width={110} height={11} style={styles.gapSm} />
        </View>
      </View>
      <View style={[styles.inset, styles.underIdentity]}>
        <Skeleton width={236} height={68} radius={14} style={styles.price} />
        <Skeleton width={150} height={16} style={styles.underPrice} />
        <Skeleton width="94%" height={20} radius={7} style={styles.gapLg} />
        <Skeleton width="62%" height={20} radius={7} style={styles.gapSm} />
      </View>
      <Skeleton width="100%" height={206} radius={0} style={styles.chart} />
      <View style={styles.pills}>
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} width={40} height={14} />)}
      </View>
      <View style={styles.stats}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={styles.stat}>
            <Skeleton width={84} height={11} />
            <Skeleton width={68} height={15} style={styles.gapSm} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** An insider's profile before it has loaded: name, where they file, the sentence, figures, the record, rows. */
export function InsiderSkeleton() {
  // A pushed page: under a frosted header (an iPhone) it starts below it, as the loaded page does.
  const headerSpace = useHeaderSpace();
  return (
    <View style={[styles.page, { paddingTop: headerSpace }]} {...busy}>
      <View style={styles.inset}>
        <Skeleton width="72%" height={40} radius={10} style={styles.gapSm} />
        <View style={styles.insiderAt}>
          <Skeleton width={28} height={28} radius={14} />
          <Skeleton width={170} height={14} />
        </View>
        <Skeleton width="94%" height={20} radius={7} style={styles.gapLg} />
        <Skeleton width="80%" height={20} radius={7} style={styles.gapSm} />
        <Skeleton width="46%" height={20} radius={7} style={styles.gapSm} />
      </View>
      {/* The page's headline figures, as they will stand: two or three across, a figure over its label (`StatFigures`). */}
      <View style={styles.figures}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={styles.figure}>
            <Skeleton width={i === 2 ? 52 : 68} height={20} style={styles.figureBar} />
            <Skeleton width={76} height={11} />
          </View>
        ))}
      </View>
      <View style={[styles.inset, styles.section]}>
        <Skeleton width={150} height={24} radius={7} />
        <View style={styles.insiderRecord}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.insiderWindow}>
              <Skeleton width={56} height={11} />
              <Skeleton width={74} height={28} radius={8} />
              <Skeleton width={64} height={11} />
            </View>
          ))}
        </View>
      </View>
      <View style={styles.gapLg}>
        <PlainRowsSkeleton rows={3} />
      </View>
    </View>
  );
}

/** A filing report before it has loaded: company and period, the facts, the summary, bars, the first item. */
export function ReportSkeleton() {
  // A pushed page: under a frosted header (an iPhone) it starts below it, as the loaded page does.
  const headerSpace = useHeaderSpace();
  return (
    <View style={[styles.page, { paddingTop: headerSpace }]} {...busy}>
      <View style={[styles.inset, styles.reportHead]}>
        <Skeleton width={200} height={12} />
        <Skeleton width="94%" height={34} radius={9} />
        <Skeleton width="70%" height={34} radius={9} />
      </View>
      <View style={[styles.inset, styles.reportHero]}>
        <Skeleton width={34} height={34} radius={17} />
        <View style={styles.rowText}>
          <Skeleton width={170} height={15} />
          <Skeleton width={132} height={12} />
        </View>
      </View>
      <View style={[styles.inset, styles.reportFacts]}>
        <Skeleton width={104} height={13} />
        <Skeleton width={84} height={13} />
        <Skeleton width={70} height={13} />
      </View>
      <View style={[styles.inset, styles.summary]}>
        {["100%", "96%", "98%", "64%"].map((w, i) => <Skeleton key={i} width={w as `${number}%`} height={15} />)}
      </View>
      <View style={[styles.inset, styles.section]}>
        <Skeleton width={190} height={24} radius={7} />
        <View style={styles.bars}>
          {[52, 64, 58, 80].map((h, i) => (
            <View key={i} style={styles.barCol}>
              <Skeleton width={30} height={h} radius={5} />
              <Skeleton width={34} height={10} />
            </View>
          ))}
        </View>
      </View>
      <View style={[styles.inset, styles.section]}>
        <Skeleton width={150} height={12} />
        <Skeleton width="88%" height={18} radius={6} style={styles.gapLg} />
        <Skeleton width="100%" height={84} radius={14} style={styles.gapLg} />
      </View>
    </View>
  );
}

/**
 * The first line of a company page: its logo, then its name and industry.
 * Shared with the page itself, so the logo slot does not move when the
 * skeleton gives way to the page.
 */
export const identityRow = { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: gutter, paddingTop: spacing.sm, minHeight: 48 + spacing.sm } as const;

const styles = themed(() => StyleSheet.create({
  underIdentity: { paddingTop: spacing.sm },
  masthead: { flex: 1, minWidth: 0 },
  page: { flex: 1, backgroundColor: colors.background },
  inset: { paddingHorizontal: gutter },
  gapSm: { marginTop: 8 },
  gapLg: { marginTop: 18 },
  shelf: { flexDirection: "row", gap: card.gap, paddingHorizontal: gutter, overflow: "hidden" },
  tile: { width: 154, backgroundColor: colors.surface, borderRadius: card.radius, padding: card.padding },
  tileTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  tileAmount: { marginTop: 16, marginBottom: 10 },
  tileLine: { marginTop: 7 },
  // As tall as a group's heading in the serif (22/28 under 22pt of space), so the first rows land where they will stay.
  dayHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: gutter, paddingTop: spacing.xl - 2, paddingBottom: spacing.sm, height: spacing.xl - 2 + 28 + spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter, height: 72 },
  rowText: { flex: 1, gap: 8, minWidth: 0 },
  rowRight: { alignItems: "flex-end", gap: 8 },
  calendarDay: { paddingHorizontal: gutter, paddingTop: 20, paddingBottom: spacing.sm },
  calendarRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, marginTop: spacing.md },
  calendarHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 14, marginTop: 16 },
  gridLabel: { marginTop: 7, alignSelf: "center" },
  reportRow: { flexDirection: "row", alignItems: "flex-start", gap: avatarGap, marginHorizontal: gutter, paddingVertical: 16 },
  reportRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  reportBody: { flex: 1, gap: 9, minWidth: 0 },
  reportMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  /** The price is 96/100: the block and its margins take the same 100pt, so nothing moves when it arrives. */
  price: { marginTop: 18, marginBottom: 14 },
  underPrice: { marginTop: 5 },
  chart: { marginTop: 22 },
  pills: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: gutter + 12, paddingTop: 18 },
  stats: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: gutter, paddingTop: sectionGap - 6, rowGap: 20 },
  stat: { width: "50%" },
  // A row of headline figures: each a 28pt figure line (its bar sits in the middle of it) over a 16pt label line.
  figures: { flexDirection: "row", paddingHorizontal: gutter, paddingTop: sectionGap - 8 },
  figure: { flex: 1, gap: 5 },
  figureBar: { marginVertical: 4 },
  insiderAt: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 16 },
  insiderRecord: { flexDirection: "row", marginTop: 18 },
  insiderWindow: { flex: 1, gap: 8 },
  reportHead: { paddingTop: spacing.md, gap: 10 },
  reportHero: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingTop: spacing.lg },
  reportFacts: { flexDirection: "row", gap: 14, paddingTop: 18 },
  summary: { gap: 10, paddingTop: 22 },
  section: { paddingTop: sectionGap },
  bars: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-around", paddingTop: 22 },
  barCol: { alignItems: "center", gap: 8 },
}));
