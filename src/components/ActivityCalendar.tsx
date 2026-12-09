import { memo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { type ActivityCalendar as Calendar, type CalendarWeek, LEVEL_LABELS, type Level } from "../lib/activityCalendar";
import { alphaHex } from "../lib/chartMorph";
import { colors, getScheme, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";

/** How to read the grid: behind the ⓘ beside the section's heading. */
export const CALENDAR_NOTE = "One square a week, Monday to Sunday; each column is a month. Open-market trades only.";

/** The grid is drawn once they traded in this many different weeks: one or two squares in 52 say nothing a sentence does not. */
export const CALENDAR_MIN_WEEKS = 3;

/** How many different weeks they traded in. */
export function tradedWeeks(calendar: Pick<Calendar, "boughtWeeks" | "soldWeeks" | "bothWeeks">): number {
  return calendar.boughtWeeks + calendar.soldWeeks - calendar.bothWeeks;
}

/** How strong a week's colour is at each level: faint for a small trade, full for $10M or more. */
const LEVEL_ALPHA: Record<"dark" | "light", number[]> = { dark: [0, 0.3, 0.52, 0.76, 1], light: [0, 0.24, 0.45, 0.7, 1] };
const GAP = 3;

function tint(color: string, level: Level): string {
  return `${color}${alphaHex(LEVEL_ALPHA[getScheme()][level])}`;
}

/** One week: empty, one colour, or split down the middle when they both bought and sold. */
function Cell({ week, size }: { week: CalendarWeek; size: number }) {
  const shape = { width: size, height: size, borderRadius: Math.max(3, size * 0.22) };
  if (week.outside) return <View style={shape} />;
  if (week.tone === "both") {
    return (
      <View style={[shape, styles.split]}>
        <View style={[styles.half, { backgroundColor: tint(colors.buy, week.buyLevel) }]} />
        <View style={[styles.half, { backgroundColor: tint(colors.sell, week.sellLevel) }]} />
      </View>
    );
  }
  const fill = week.tone === "buy" ? tint(colors.buy, week.level) : week.tone === "sell" ? tint(colors.sell, week.level) : colors.surfaceRaised;
  return <View style={[shape, { backgroundColor: fill }]} testID={week.tone ? `calendar-${week.tone}-${week.start}` : undefined} />;
}

/**
 * An insider's past year as a calendar of weeks (`activityCalendar`): one
 * square a week, each month a column of the Mondays in it, green for a week
 * they bought on the open market, red for a week they sold, split when both,
 * deeper for more money. Only real trades; a quiet year is drawn quiet. A key
 * in words says what the colours and depths mean (how to read the grid is in
 * the section's ⓘ, `CALENDAR_NOTE`), and screen readers hear the year as one
 * sentence.
 */
export const ActivityCalendarView = memo(function ActivityCalendarView({ calendar }: { calendar: Calendar }) {
  const { width } = useWindowDimensions();
  const columns = calendar.months.length;
  const size = Math.max(10, Math.floor((width - gutter * 2 - GAP * (columns - 1)) / columns));
  const tones = [calendar.boughtWeeks ? "buy" : null, calendar.soldWeeks ? "sell" : null, calendar.bothWeeks ? "both" : null].filter(Boolean);
  return (
    <View style={styles.wrap}>
      <AppText variant="body" style={styles.summary} testID="calendar-summary">{calendar.summary}</AppText>
      <View
        style={styles.grid}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Calendar of the past 52 weeks. ${calendar.summary}`}
        testID="activity-calendar"
      >
        {calendar.months.map((m, i) => (
          <View key={m.key} style={[styles.column, { width: size }]}>
            {m.weeks.map((w) => (
              <Cell key={w.start} week={w} size={size} />
            ))}
            {/* Five rows in every column, so the month names line up. */}
            {m.weeks.length < 5 ? <View style={{ height: size }} /> : null}
            <AppText variant="mono" allowFontScaling={false} style={[styles.month, i === columns - 1 && styles.monthNow]} numberOfLines={1}>
              {m.label.charAt(0)}
            </AppText>
          </View>
        ))}
      </View>
      <View style={styles.key} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.keyRow}>
          {tones.includes("buy") || !tones.length ? <KeyItem fill={colors.buy} label="Bought" /> : null}
          {tones.includes("sell") || !tones.length ? <KeyItem fill={colors.sell} label="Sold" /> : null}
          {tones.includes("both") ? <KeyItem split label="Both in one week" /> : null}
          <KeyItem fill={colors.surfaceRaised} label="Neither" />
        </View>
        <View style={styles.keyRow}>
          <AppText variant="micro" style={styles.keyLead}>Deeper is more money:</AppText>
          {([1, 2, 3, 4] as Level[]).map((level) => (
            <View key={level} style={styles.keyItem}>
              <View style={[styles.swatch, { backgroundColor: tint(colors.textMuted, level) }]} />
              <AppText variant="micro">{LEVEL_LABELS[level - 1]}</AppText>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
});

function KeyItem({ fill, split, label }: { fill?: string; split?: boolean; label: string }) {
  return (
    <View style={styles.keyItem}>
      {split ? (
        <View style={[styles.swatch, styles.split]}>
          <View style={[styles.half, { backgroundColor: colors.buy }]} />
          <View style={[styles.half, { backgroundColor: colors.sell }]} />
        </View>
      ) : (
        <View style={[styles.swatch, { backgroundColor: fill }]} />
      )}
      <AppText variant="micro">{label}</AppText>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  wrap: { paddingHorizontal: gutter },
  summary: { marginBottom: spacing.lg },
  grid: { flexDirection: "row", gap: GAP },
  column: { gap: GAP, alignItems: "center" },
  month: { fontSize: 11, lineHeight: 14, marginTop: 3, color: colors.textMuted, textAlign: "center" },
  monthNow: { color: colors.text },
  split: { flexDirection: "row", overflow: "hidden" },
  half: { flex: 1 },
  key: { marginTop: spacing.md, gap: 8 },
  keyRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 14, rowGap: 6 },
  keyLead: { marginRight: -4 },
  keyItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 2.5 },
}));
