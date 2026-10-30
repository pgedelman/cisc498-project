import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { type EarningsEvent, earningsOutcome, formatEps, formatSurprise, HOUR_LABEL } from "../lib/earnings";
import { formatCompactCurrency } from "../lib/format";
import { colors, fonts, radius } from "../theme";
import { AppText } from "./AppText";
import { StockRow } from "./StockRow";
import { ChangeText } from "./ui";

const OUTCOME = {
  beat: { text: "Beat", color: colors.buy },
  miss: { text: "Miss", color: colors.sell },
  inline: { text: "In line", color: colors.textMuted },
  pending: { text: "", color: colors.textMuted },
} as const;

const HOUR_ICON = { bmo: "sunny-outline", amc: "moon-outline", dmh: "time-outline" } as const;

/**
 * One company's earnings: logo, when (before open / after close), EPS estimate,
 * and once reported, beat or miss and how the stock moved the next session.
 */
export const EarningsRow = memo(function EarningsRow({
  event,
  move,
  onPress,
}: {
  event: EarningsEvent;
  /** The stock's move on the session after the report. */
  move?: number | null;
  onPress: () => void;
}) {
  const outcome = earningsOutcome(event);
  const o = OUTCOME[outcome];
  const reported = outcome !== "pending";
  const hour = event.hour ? HOUR_LABEL[event.hour] : null;
  const insiders = event.insider_buys_30d > 0;
  return (
    <StockRow
      ticker={event.ticker}
      name={event.company_name}
      logoUrl={event.logo_url}
      subtitle={[hour, event.market_cap ? formatCompactCurrency(event.market_cap) : null].filter(Boolean).join(" · ") || event.company_name}
      badges={
        <>
          {event.hour && event.hour in HOUR_ICON ? (
            <Ionicons name={HOUR_ICON[event.hour as keyof typeof HOUR_ICON]} size={13} color={colors.textMuted} />
          ) : null}
          {insiders ? (
            <View style={styles.insiderBadge}>
              <Ionicons name="person" size={9} color={colors.onPrimary} />
              <AppText style={styles.insiderText}>{event.insider_buys_30d}</AppText>
            </View>
          ) : null}
        </>
      }
      right={reported ? (
        <>
          <View style={[styles.tag, { backgroundColor: `${o.color}22` }]}>
            <AppText variant="micro" color={o.color} style={styles.tagText}>
              {o.text}{formatSurprise(event.eps_surprise_pct)}
            </AppText>
          </View>
          {move !== undefined && move !== null ? (
            <AppText variant="micro">Stock <ChangeText change={move} /></AppText>
          ) : (
            <AppText variant="micro" tabular>{formatEps(event.eps_actual)} vs {formatEps(event.eps_estimate)}</AppText>
          )}
        </>
      ) : (
        <>
          <AppText variant="micro">EPS est.</AppText>
          <AppText variant="bodyStrong" tabular>{formatEps(event.eps_estimate)}</AppText>
        </>
      )}
      onPress={onPress}
      accessibilityLabel={`${event.ticker}, ${event.company_name}. Q${event.fiscal_quarter} earnings${hour ? `, ${hour}` : ""}. EPS estimate ${
        formatEps(event.eps_estimate)
      }${reported ? `, actual ${formatEps(event.eps_actual)}, ${o.text}` : ""}.${
        insiders ? ` Insiders bought ${event.insider_buys_30d} times in the 30 days before.` : ""
      }`}
      testID={`earnings-row-${event.ticker}`}
    />
  );
});

const styles = StyleSheet.create({
  tag: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontFamily: fonts.semibold },
  insiderBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: colors.buy,
    borderRadius: radius.pill,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  insiderText: { fontFamily: fonts.bold, fontSize: 10, color: colors.onPrimary },
});
