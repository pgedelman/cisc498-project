import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { type EarningsEvent, earningsOutcome, formatEps, formatSurprise, HOUR_LABEL } from "../lib/earnings";
import { formatCompactCurrency } from "../lib/format";
import { colors, fonts, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";
import { TickerAvatar } from "./ui";

const OUTCOME = {
  beat: { text: "Beat", color: colors.buy },
  miss: { text: "Miss", color: colors.sell },
  inline: { text: "In line", color: colors.textMuted },
  pending: { text: "", color: colors.textMuted },
} as const;


/**
 * One company's earnings: when, the EPS estimate (and actual once reported),
 * and what insiders did in the 30 days before.
 */
export const EarningsRow = memo(function EarningsRow({ event, onPress }: { event: EarningsEvent; onPress: () => void }) {
  const outcome = earningsOutcome(event);
  const o = OUTCOME[outcome];
  const reported = outcome !== "pending";
  const hour = event.hour ? HOUR_LABEL[event.hour] : null;
  const insiders = event.insider_buys_30d > 0
    ? `Insiders bought ${event.insider_buys_30d}\u00d7 in the 30 days before`
    : event.insider_sells_30d > 0
    ? `Insiders sold ${event.insider_sells_30d}\u00d7 in the 30 days before`
    : null;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${event.ticker}, ${event.company_name}. Q${event.fiscal_quarter} earnings${
        hour ? `, ${hour}` : ""
      }. EPS estimate ${formatEps(event.eps_estimate)}${reported ? `, actual ${formatEps(event.eps_actual)}, ${o.text}` : ""}.${
        insiders ? ` ${insiders}.` : ""
      }`}
      testID={`earnings-row-${event.ticker}`}
    >
      <TickerAvatar ticker={event.ticker} logoUrl={event.logo_url} />
      <View style={styles.body}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {event.ticker}
          <AppText variant="caption"> {event.company_name}</AppText>
        </AppText>
        <AppText variant="caption" numberOfLines={1}>
          Q{event.fiscal_quarter} {event.fiscal_year}
          {hour ? ` \u00b7 ${hour}` : ""}
          {event.market_cap ? ` \u00b7 ${formatCompactCurrency(event.market_cap)}` : ""}
        </AppText>
        {insiders ? (
          <AppText variant="caption" numberOfLines={1} color={event.insider_buys_30d > 0 ? colors.buy : colors.sell}>
            {insiders}
          </AppText>
        ) : null}
      </View>
      <View style={styles.right}>
        {reported ? (
          <>
            <View style={[styles.tag, { backgroundColor: `${o.color}22` }]}>
              <AppText variant="micro" color={o.color} style={styles.tagText}>
                {o.text}
                {formatSurprise(event.eps_surprise_pct)}
              </AppText>
            </View>
            <AppText variant="caption" tabular>
              {formatEps(event.eps_actual)} vs {formatEps(event.eps_estimate)}
            </AppText>
          </>
        ) : (
          <>
            <AppText variant="micro">EPS est.</AppText>
            <AppText variant="bodyStrong" tabular>
              {formatEps(event.eps_estimate)}
            </AppText>
          </>
        )}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: gutter,
    paddingVertical: spacing.md,
    minHeight: 64,
  },
  pressed: { opacity: 0.7 },
  body: { flex: 1, gap: 2 },
  right: { alignItems: "flex-end", gap: 4 },
  tag: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontFamily: fonts.semibold },
});
