import { Ionicons } from "@expo/vector-icons";
import { memo, useState } from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";
import { awaitingResults, type CalendarView, type EarningsEvent, earningsOutcome, featuredEarnings, HOUR_LABEL } from "../lib/earnings";
import { formatChange } from "../lib/format";
import { shortCompany } from "../lib/headline";
import { colors, fonts, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Touchable } from "./Touchable";

const COLUMNS = 5;
const GAP = 10;
const ROW_GAP = 14;
/** A large tile is two columns wide. */
const BIG_SPAN = 2;
/** Cells on show before "+N": two rows on a plain day, three when a large tile leads it. */
const cellsShown = (bigs: number) => (bigs > 0 ? COLUMNS * 3 - bigs * BIG_SPAN * 2 : COLUMNS * 2);

const HOURS: { key: string; icon: "sunny-outline" | "moon-outline" | "time-outline" }[] = [
  { key: "bmo", icon: "sunny-outline" },
  { key: "amc", icon: "moon-outline" },
  { key: "dmh", icon: "time-outline" },
];

type Day = { day: string; data: EarningsEvent[] };

/** One company on the calendar: its logo as a rounded square, the ticker under it, a dot when insiders bought first. */
const Tile = memo(function Tile({ event, size, big = false, reported, awaiting, onPress }: { event: EarningsEvent; size: number; /** One of the day's largest companies: drawn two columns wide, with its name. */ big?: boolean; reported: boolean; awaiting: boolean; onPress: () => void }) {
  const [failed, setFailed] = useState(false);
  const outcome = earningsOutcome(event);
  const insiders = event.insider_buys_30d > 0;
  const surprise = event.eps_surprise_pct;
  const hourIcon = HOURS.find((h) => h.key === event.hour)?.icon;
  // A reported week reads as a heat map: the tile sits on green for a beat, red for a miss. The label stays.
  const tint = !reported || outcome === "pending" ? null : outcome === "beat" ? colors.buyMuted : outcome === "miss" ? colors.sellMuted : colors.neutralMuted;
  const result = outcome === "beat" ? "Beat" : outcome === "miss" ? "Miss" : outcome === "inline" ? "In line" : "";
  return (
    <Touchable
      onPress={onPress}
      scale={0.94}
      haptic="tick"
      style={{ width: size }}
      accessibilityRole="button"
      accessibilityLabel={[
        `${event.ticker}, ${event.company_name}`,
        event.hour && HOUR_LABEL[event.hour] ? HOUR_LABEL[event.hour] : null,
        reported ? result : null,
        awaiting ? "Results pending" : null,
        insiders ? `${event.insider_buys_30d} insider${event.insider_buys_30d === 1 ? "" : "s"} bought in the 30 days before` : null,
      ].filter(Boolean).join(". ")}
      testID={`earnings-tile-${event.ticker}`}
    >
      {tint ? <View style={[styles.tint, big && styles.tintBig, { backgroundColor: tint }]} /> : null}
      <View style={[styles.logo, big && styles.logoBig, { width: size, height: size }]}>
        {event.logo_url && !failed ? (
          <Image source={{ uri: event.logo_url }} style={styles.image} resizeMode="cover" onError={() => setFailed(true)} />
        ) : (
          <View style={styles.letters}>
            <AppText style={[styles.lettersText, big && styles.lettersBig]} numberOfLines={1}>{event.ticker.slice(0, 4)}</AppText>
          </View>
        )}
      </View>
      {insiders ? <View style={styles.insider} /> : null}
      <View style={styles.caption}>
        {hourIcon ? <Ionicons name={hourIcon} size={10} color={colors.textMuted} /> : null}
        <AppText style={[styles.ticker, big && styles.tickerBig]} numberOfLines={1}>{event.ticker}</AppText>
      </View>
      {big ? <AppText style={styles.name} numberOfLines={1}>{shortCompany(event.company_name, event.ticker)}</AppText> : null}
      {reported && outcome !== "pending" ? (
        <AppText style={[styles.result, big && styles.resultBig, { color: outcome === "beat" ? colors.buy : outcome === "miss" ? colors.sell : colors.textMuted }]} numberOfLines={1}>
          {big && surprise !== null && Math.abs(surprise) <= 5 ? `${result} ${formatChange(surprise, 0)}` : surprise !== null && Math.abs(surprise) <= 5 ? formatChange(surprise, 0) : result}
        </AppText>
      ) : awaiting ? (
        <AppText style={[styles.result, big && styles.resultBig, { color: colors.textMuted }]} numberOfLines={1}>Pending</AppText>
      ) : null}
    </Touchable>
  );
});

/**
 * The earnings calendar as a wall of logos: one band per day, before the
 * open first and after the close next (a small sun or moon beside each
 * ticker). Tap a logo for the company; "+N" opens the rest of the day.
 */
export function EarningsCalendar({
  days,
  view,
  today,
  heading,
  onOpen,
}: {
  days: Day[];
  view: CalendarView;
  today: string;
  heading: (day: string) => string;
  onOpen: (event: EarningsEvent) => void;
}) {
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const size = Math.floor((Math.min(width, 560) - gutter * 2 - GAP * (COLUMNS - 1)) / COLUMNS);
  const bigSize = size * BIG_SPAN + GAP * (BIG_SPAN - 1);
  const reported = view === "reported";

  return (
    <View>
      <View style={styles.legend}>
        <Ionicons name="sunny-outline" size={12} color={colors.textMuted} />
        <AppText variant="eyebrow">Before open</AppText>
        <Ionicons name="moon-outline" size={12} color={colors.textMuted} style={styles.legendGap} />
        <AppText variant="eyebrow">After close</AppText>
      </View>
      {days.map((d, index) => {
        const expanded = !!open[d.day];
        // The day's largest companies lead it, two columns wide; the rest fill the grid beside and under them.
        const bigs = featuredEarnings(d.data);
        const bigIds = new Set(bigs.map((e) => e.company_id));
        const small = d.data.filter((e) => !bigIds.has(e.company_id));
        const shown = cellsShown(bigs.length);
        const overflow = small.length > shown;
        // The day arrives biggest first; when it overflows, the biggest stay on show.
        const top = new Set(small.slice(0, shown - 1).map((e) => e.company_id));
        // Before the open first, then after the close, then unannounced; biggest first within each.
        const order = (e: EarningsEvent) => (e.hour === "bmo" ? 0 : e.hour === "dmh" ? 1 : e.hour === "amc" ? 2 : 3);
        const sorted = [...small].sort((x, y) => order(x) - order(y));
        const rows = overflow && !expanded ? sorted.filter((e) => top.has(e.company_id)) : sorted;
        const more = small.length - rows.length;
        // Beside the large tiles: the remaining columns, two rows deep.
        const besideColumns = COLUMNS - bigs.length * BIG_SPAN;
        const beside = bigs.length ? rows.slice(0, besideColumns * 2) : [];
        const under = rows.slice(beside.length);
        const moreInBeside = bigs.length > 0 && more > 0 && under.length === 0;
        const tile = (e: EarningsEvent, big = false) => (
          <Tile key={`${e.company_id}-${e.fiscal_year}-${e.fiscal_quarter}`} event={e} big={big} size={big ? bigSize : size} reported={reported} awaiting={reported && awaitingResults(e, today)} onPress={() => onOpen(e)} />
        );
        const moreTile = more > 0 ? (
          <Touchable
            key="more"
            onPress={() => setOpen((o) => ({ ...o, [d.day]: true }))}
            scale={0.94}
            haptic="tick"
            style={{ width: size }}
            accessibilityRole="button"
            accessibilityLabel={`Show ${more} more on ${heading(d.day)}`}
          >
            <View style={[styles.logo, styles.more, { width: size, height: size }]}>
              <AppText style={styles.moreText}>+{more}</AppText>
            </View>
            <AppText style={[styles.ticker, styles.moreLabel]}>more</AppText>
          </Touchable>
        ) : null;
        return (
          <View key={d.day} style={[styles.day, index > 0 && styles.dayRule]}>
            <View style={styles.dayHead}>
              <AppText variant="heading" accessibilityRole="header">{heading(d.day)}</AppText>
              {d.day === today ? <View style={styles.todayDot} /> : null}
              <AppText variant="eyebrow" style={styles.count}>
                {d.data.length} {d.data.length === 1 ? "report" : "reports"}
              </AppText>
            </View>
            {bigs.length ? (
              <View style={styles.feature}>
                {bigs.map((e) => tile(e, true))}
                <View style={[styles.grid, styles.beside, { width: besideColumns * size + (besideColumns - 1) * GAP }]}>
                  {beside.map((e) => tile(e))}
                  {moreInBeside ? moreTile : null}
                </View>
              </View>
            ) : null}
            {under.length || (moreTile && !moreInBeside) ? (
              <View style={styles.grid}>
                {under.map((e) => tile(e))}
                {moreInBeside ? null : moreTile}
              </View>
            ) : null}
            {expanded && overflow ? (
              <Touchable onPress={() => setOpen((o) => ({ ...o, [d.day]: false }))} hitSlop={14} haptic="tick" accessibilityRole="button" style={styles.less}>
                <AppText variant="caption">Show fewer</AppText>
              </Touchable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** "64 companies report this week. Nvidia, Walmart and Home Depot are the biggest." */
export function calendarSentence(days: Day[], view: CalendarView): string | null {
  const all = days.flatMap((d) => d.data);
  if (!all.length) return null;
  const count = `${all.length} ${all.length === 1 ? "company" : "companies"}`;
  if (view === "reported") {
    const beat = all.filter((e) => earningsOutcome(e) === "beat").length;
    const miss = all.filter((e) => earningsOutcome(e) === "miss").length;
    const landed = all.filter((e) => earningsOutcome(e) !== "pending").length;
    const head = `${count} reported in the past week.`;
    // Results arrive after the report; say how many are in, never count a missing one as a miss.
    if (landed === 0) return `${head} Their results have not arrived yet.`;
    if (landed < all.length) return `${head} Results are in for ${landed}: ${beat} beat expectations and ${miss} missed.`;
    return `${head} ${beat} beat expectations and ${miss} missed.`;
  }
  const names = [...all]
    .sort((a, b) => (b.market_cap ?? 0) - (a.market_cap ?? 0))
    .slice(0, 3)
    .map((e) => shortCompany(e.company_name, e.ticker));
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${count} ${all.length === 1 ? "reports" : "report"} in the next week. ${list} ${names.length === 1 ? "is" : "are"} the biggest.`;
}

const styles = themed(() => StyleSheet.create({
  day: { paddingHorizontal: gutter, paddingTop: 20, paddingBottom: spacing.sm },
  dayRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, marginTop: spacing.md },
  dayHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  todayDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 4 },
  count: { marginLeft: "auto" },
  legend: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: gutter, marginTop: spacing.md },
  legendGap: { marginLeft: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: GAP, rowGap: ROW_GAP, marginTop: 14 },
  feature: { flexDirection: "row", alignItems: "flex-start", gap: GAP, marginTop: 14 },
  beside: { marginTop: 0, alignContent: "flex-start" },
  tint: { position: "absolute", left: 0, right: 0, top: 14, bottom: -5, borderRadius: 14 },
  tintBig: { borderRadius: 20 },
  logoBig: { borderRadius: 24 },
  lettersBig: { fontSize: 20 },
  tickerBig: { fontSize: 13, lineHeight: 17, color: colors.text },
  name: { ...fonts.regular, fontSize: 12, lineHeight: 15, color: colors.textMuted, textAlign: "center", paddingHorizontal: 6 },
  resultBig: { fontSize: 11.5, lineHeight: 15, marginTop: 1 },
  caption: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, marginTop: 5 },
  moreLabel: { marginTop: 5 },
  logo: {
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
    // A white tile needs no outline on the dark page; on paper it is lifted by the card shadow.
    ...(colors.shadowCard === "none" ? null : { boxShadow: colors.shadowCard }),
  },
  image: { width: "100%", height: "100%" },
  letters: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceRaised },
  lettersText: { ...fonts.monoMedium, fontSize: 12, color: colors.text },
  insider: {
    position: "absolute",
    top: -3,
    right: -3,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.buy,
    borderWidth: 2,
    borderColor: colors.background,
  },
  ticker: { ...fonts.monoMedium, fontSize: 11, lineHeight: 15, letterSpacing: 0.3, color: colors.textSecondary, textAlign: "center" },
  result: { ...fonts.mono, fontSize: 10.5, lineHeight: 13, textAlign: "center" },
  more: { alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  moreText: { ...fonts.serif, fontSize: 22, lineHeight: 26, color: colors.text },
  less: { alignSelf: "flex-start", marginTop: spacing.md },
}));
