import { ScrollView, StyleSheet, View } from "react-native";
import {
  type CalendarView,
  type EarningsEvent,
  earningsOutcome,
  formatEps,
  formatSurpriseShort,
  headliners,
  HOUR_LABEL,
  reportDayLabel,
  resultTally,
} from "../lib/earnings";
import { formatCompactCurrency } from "../lib/format";
import { shortCompany } from "../lib/headline";
import { card, colors, fonts, gutter, radius, spacing, themed, lift } from "../theme";
import { AppText } from "./AppText";
import { calendarSentence } from "./EarningsCalendar";
import { Touchable } from "./Touchable";
import { TickerAvatar } from "./ui";

type Day = { day: string; data: EarningsEvent[] };

const OUTCOME = () => ({
  beat: { text: "Beat", color: colors.buy, wash: colors.buyHighlight },
  miss: { text: "Miss", color: colors.sell, wash: colors.sellHighlight },
  inline: { text: "In line", color: colors.textSecondary, wash: "transparent" },
  pending: { text: "Pending", color: colors.textMuted, wash: "transparent" },
}) as const;

/** How the week's results landed, as one bar: beats, in line, misses, then those still to come. */
function ResultsBar({ events }: { events: EarningsEvent[] }) {
  const t = resultTally(events);
  const landed = t.beat + t.inline + t.miss;
  if (landed === 0) return null;
  const parts = [
    { key: "beat", n: t.beat, color: colors.buy, label: "beat" },
    { key: "inline", n: t.inline, color: colors.textFaint, label: "in line" },
    { key: "miss", n: t.miss, color: colors.sell, label: "missed" },
    { key: "pending", n: t.pending, color: colors.border, label: "pending" },
  ].filter((p) => p.n > 0);
  return (
    <View
      style={styles.results}
      accessible
      accessibilityLabel={parts.map((p) => `${p.n} ${p.label}`).join(", ")}
      testID="earnings-results-bar"
    >
      <View style={styles.bar}>
        {parts.map((p) => <View key={p.key} style={[styles.barPart, { flex: p.n, backgroundColor: p.color }]} />)}
      </View>
      <View style={styles.legend}>
        {parts.map((p) => (
          <View key={p.key} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: p.color }]} />
            <AppText variant="eyebrow" color={p.key === "beat" ? colors.buy : p.key === "miss" ? colors.sell : undefined}>
              {p.n} {p.label}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

/** One of the week's biggest reports as a card: who, when, and what is expected or how it landed. */
function Headliner({ event, today, onPress }: { event: EarningsEvent; today: string; onPress: () => void }) {
  const outcome = earningsOutcome(event);
  const o = OUTCOME()[outcome];
  const reported = outcome !== "pending";
  const when = [reportDayLabel(event.report_date, today).short, event.hour ? HOUR_LABEL[event.hour] : null].filter(Boolean).join(" · ");
  const revenue = reported ? event.revenue_actual : event.revenue_estimate;
  const insiders = event.insider_buys_30d;
  const name = shortCompany(event.company_name, event.ticker);
  return (
    <Touchable
      onPress={onPress}
      haptic="tick"
      scale={0.97}
      style={[styles.card, reported && o.wash !== "transparent" && { backgroundColor: o.wash }]}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${when}. ${
        reported
          ? `${o.text}${outcome === "inline" ? "" : formatSurpriseShort(event.eps_surprise_pct)}, earnings per share ${formatEps(event.eps_actual)} against ${formatEps(event.eps_estimate)} expected.`
          : `Earnings per share expected ${formatEps(event.eps_estimate)}.`
      }${insiders > 0 ? ` Insiders bought ${insiders} ${insiders === 1 ? "time" : "times"} in the 30 days before.` : ""}`}
      testID={`earnings-headliner-${event.ticker}`}
    >
      <View style={styles.cardTop}>
        <TickerAvatar ticker={event.ticker} logoUrl={event.logo_url} size={44} />
        <View style={styles.cardWho}>
          <AppText variant="figure" numberOfLines={1}>{event.ticker}</AppText>
          <AppText variant="caption" numberOfLines={1}>{name}</AppText>
        </View>
      </View>
      <AppText variant="eyebrow" numberOfLines={1} style={styles.cardWhen}>{when}</AppText>
      {reported ? (
        <>
          <AppText style={[styles.cardFigure, { color: o.color }]} numberOfLines={1}>
            {o.text}{outcome === "inline" ? "" : formatSurpriseShort(event.eps_surprise_pct)}
          </AppText>
          <AppText variant="micro" tabular numberOfLines={1}>
            {formatEps(event.eps_actual)} vs {formatEps(event.eps_estimate)} expected
          </AppText>
        </>
      ) : (
        <>
          <AppText style={styles.cardFigure} numberOfLines={1}>{formatEps(event.eps_estimate)}</AppText>
          <AppText variant="micro" numberOfLines={1}>
            EPS expected{revenue ? ` · ${formatCompactCurrency(revenue)} revenue` : ""}
          </AppText>
        </>
      )}
      <View style={styles.cardFoot}>
        {insiders > 0 ? (
          <>
            <View style={styles.insiderDot} />
            <AppText style={styles.insiderText} numberOfLines={1}>
              {insiders} insider {insiders === 1 ? "buy" : "buys"} before
            </AppText>
          </>
        ) : reported && revenue ? (
          <AppText variant="micro" numberOfLines={1}>{formatCompactCurrency(revenue)} revenue</AppText>
        ) : (
          <AppText variant="micro" numberOfLines={1}>
            {event.market_cap ? `${formatCompactCurrency(event.market_cap)} company` : `Q${event.fiscal_quarter}`}
          </AppText>
        )}
      </View>
    </Touchable>
  );
}

/**
 * The top of the Earnings tab: the week in one sentence, how results landed
 * (once companies have reported), and the biggest reports as a shelf of cards.
 */
export function EarningsLead({
  days,
  view,
  today,
  onOpen,
}: {
  days: Day[];
  view: CalendarView;
  today: string;
  onOpen: (event: EarningsEvent) => void;
}) {
  const sentence = calendarSentence(days, view);
  if (!sentence) return null;
  const all = days.flatMap((d) => d.data);
  const big = headliners(days, 6);
  return (
    <View testID="earnings-lead">
      <AppText variant="lead" style={styles.sentence} accessibilityRole="header">{sentence}</AppText>
      {view === "reported" ? <ResultsBar events={all} /> : null}
      {big.length >= 2 ? (
        <>
          <AppText variant="eyebrow" style={styles.shelfLabel}>{view === "upcoming" ? "The big ones" : "The biggest results"}</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf} decelerationRate="fast" snapToInterval={CARD_W + spacing.sm}>
            {big.map((e) => <Headliner key={e.company_id} event={e} today={today} onPress={() => onOpen(e)} />)}
          </ScrollView>
        </>
      ) : null}
    </View>
  );
}

/** The day's biggest companies as overlapping logos, for a day card. */
export function DayLogos({ events, ring }: { events: EarningsEvent[]; ring: string }) {
  const top = events.slice(0, 3);
  if (top.length === 0) return null;
  return (
    <View style={styles.logos} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {top.map((e, i) => (
        <View key={e.company_id} style={[styles.logoRing, { borderColor: ring, marginLeft: i === 0 ? 0 : -7, zIndex: 3 - i }]}>
          <TickerAvatar ticker={e.ticker} logoUrl={e.logo_url} size={22} />
        </View>
      ))}
    </View>
  );
}

const CARD_W = 228;

const styles = themed(() => StyleSheet.create({
  sentence: { paddingHorizontal: gutter, marginTop: spacing.lg },
  results: { paddingHorizontal: gutter, marginTop: spacing.lg, gap: spacing.sm },
  bar: { flexDirection: "row", height: 8, borderRadius: 4, overflow: "hidden", gap: 2 },
  barPart: { height: 8, borderRadius: 2 },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.lg, rowGap: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 6, height: 6, borderRadius: 3 },
  shelfLabel: { paddingHorizontal: gutter, marginTop: spacing.xl },
  shelf: { gap: card.gap, paddingHorizontal: gutter, paddingTop: spacing.md, paddingBottom: 28, marginBottom: -28 },
  card: { width: CARD_W, padding: card.padding, borderRadius: card.radius, ...lift("card") },
  cardTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  cardWho: { flex: 1, minWidth: 0 },
  cardWhen: { marginTop: spacing.lg },
  cardFigure: { ...fonts.serif, fontSize: 32, lineHeight: 38, letterSpacing: -0.3, color: colors.text, marginTop: 2 },
  cardFoot: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.md, minHeight: 18 },
  insiderDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.buy },
  insiderText: { ...fonts.medium, fontSize: 13, lineHeight: 18, color: colors.buy, flexShrink: 1 },
  logos: { flexDirection: "row", marginTop: spacing.sm },
  logoRing: { borderWidth: 2, borderRadius: 13 },
}));
