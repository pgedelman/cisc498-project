import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { type EarningsEvent, earningsOutcome } from "../lib/earnings";
import { shortCompany } from "../lib/headline";
import { colors, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Skeleton, TickerAvatar } from "./ui";

/** How many of the week's largest companies show, and their size. */
const SHOWN = 5;
const LOGO = 30;
/** How far each logo tucks under the one before it. */
const OVERLAP = 8;

/**
 * The week at a glance, as one quiet row: the largest companies reporting
 * (or that reported), their logos overlapping, then the count in the mono
 * face ("78 reports"; in Just reported "41 of 62 beat"). Numbers and logos,
 * never a sentence. It keeps its height while the week loads.
 */
export const EarningsSummary = memo(function EarningsSummary({ events, upcoming, loading }: { events: readonly EarningsEvent[]; upcoming: boolean; loading: boolean }) {
  if (loading) {
    return (
      <View style={styles.row} accessible accessibilityLabel="Loading" accessibilityRole="progressbar" testID="earnings-summary">
        <View style={styles.logos}>
          {Array.from({ length: SHOWN }, (_, i) => (
            <Skeleton key={i} width={LOGO} height={LOGO} radius={LOGO / 2} style={i > 0 ? styles.tuck : undefined} />
          ))}
        </View>
        <Skeleton width={84} height={14} />
      </View>
    );
  }
  if (!events.length) return null;
  const largest = [...events].sort((a, b) => (b.market_cap ?? 0) - (a.market_cap ?? 0)).slice(0, SHOWN);
  const inResults = events.filter((e) => earningsOutcome(e) !== "pending");
  const beat = inResults.filter((e) => earningsOutcome(e) === "beat").length;
  const said = upcoming
    ? `${events.length} ${events.length === 1 ? "report" : "reports"} this week`
    : `${beat} of ${inResults.length} results beat the estimate`;
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${said}. The largest: ${largest.map((e) => shortCompany(e.company_name, e.ticker)).join(", ")}.`}
      testID="earnings-summary"
    >
      <View style={styles.logos}>
        {largest.map((e, i) => (
          <View key={e.company_id} style={[styles.disc, i > 0 && styles.tuck, { zIndex: SHOWN - i }]}>
            <TickerAvatar ticker={e.ticker} logoUrl={e.logo_url} size={LOGO} />
          </View>
        ))}
      </View>
      <AppText variant="caption" numberOfLines={1} style={styles.count}>
        {upcoming ? (
          <>
            <AppText variant="figure" tabular color={colors.text}>{events.length}</AppText>
            {events.length === 1 ? " report" : " reports"}
          </>
        ) : (
          <>
            <AppText variant="figure" tabular color={colors.text}>{beat}</AppText>
            {" of "}
            <AppText variant="figure" tabular color={colors.text}>{inResults.length}</AppText>
            {" beat"}
          </>
        )}
      </AppText>
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: gutter,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
    minHeight: LOGO + 4 + spacing.md + spacing.xs,
  },
  logos: { flexDirection: "row", alignItems: "center" },
  // Each logo is cut out of the one under it by a ring of the page's colour.
  disc: { padding: 2, borderRadius: LOGO, backgroundColor: colors.background },
  tuck: { marginLeft: -OVERLAP },
  count: { flexShrink: 1 },
}));
