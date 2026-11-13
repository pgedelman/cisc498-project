import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { awaitingResults, type EarningsEvent, earningsOutcome, formatEps, formatSurpriseShort, HOUR_LABEL } from "../lib/earnings";
import { formatCompactCurrency } from "../lib/format";
import { colors, fonts, themed } from "../theme";
import { AppText } from "./AppText";
import { StockRow } from "./StockRow";
import { changeLabel } from "./ui";

const OUTCOME = () => ({
  beat: { text: "Beat", color: colors.buy },
  miss: { text: "Miss", color: colors.sell },
  inline: { text: "In line", color: colors.textSecondary },
  pending: { text: "", color: colors.textMuted },
}) as const;

const HOUR_ICON = { bmo: "sunny-outline", amc: "moon-outline", dmh: "time-outline" } as const;

/**
 * One company's earnings: logo, when (before open / after close), EPS estimate,
 * and once reported, beat or miss and how the stock moved the next session.
 * A company whose date has passed without a stored result says "Results
 * pending" under its estimate instead of pretending to be upcoming.
 */
export const EarningsRow = memo(function EarningsRow({
  event,
  move,
  today,
  onPress,
}: {
  event: EarningsEvent;
  /** Today (YYYY-MM-DD): lets the row tell a report that is due from one whose results are late. */
  today?: string;
  /** The stock's move on the session after the report. */
  move?: number | null;
  onPress: () => void;
}) {
  const outcome = earningsOutcome(event);
  const o = OUTCOME()[outcome];
  const reported = outcome !== "pending";
  const hour = event.hour ? HOUR_LABEL[event.hour] : null;
  const insiders = event.insider_buys_30d > 0;
  const awaiting = today !== undefined && awaitingResults(event, today);
  return (
    <StockRow
      ticker={event.ticker}
      name={event.company_name}
      logoUrl={event.logo_url}
      subtitle={[hour, event.market_cap ? formatCompactCurrency(event.market_cap) : null].filter(Boolean).join(" · ") || event.company_name}
      badges={
        <>
          {event.hour && event.hour in HOUR_ICON ? (
            <Ionicons name={HOUR_ICON[event.hour as keyof typeof HOUR_ICON]} size={14} color={colors.textFaint} />
          ) : null}
          {insiders ? (
            <View style={styles.insiderBadge}>
              <View style={styles.insiderDot} />
              <AppText style={styles.insiderText}>{event.insider_buys_30d} insider{event.insider_buys_30d === 1 ? "" : "s"}</AppText>
            </View>
          ) : null}
        </>
      }
      right={reported ? (
        <>
          <AppText variant="figure" color={o.color} tabular>
            {o.text}{outcome === "inline" ? "" : formatSurpriseShort(event.eps_surprise_pct)}
          </AppText>
          {move !== undefined && move !== null ? (
            <AppText variant="micro" tabular>
              Stock <AppText variant="micro" tabular color={move >= 0 ? colors.buy : colors.sell}>{changeLabel(move, 1)}</AppText>
            </AppText>
          ) : (
            <AppText variant="micro" tabular>{formatEps(event.eps_actual)} vs {formatEps(event.eps_estimate)}</AppText>
          )}
        </>
      ) : (
        <>
          <AppText variant="figure" tabular color={awaiting ? colors.textSecondary : undefined}>{formatEps(event.eps_estimate)}</AppText>
          <AppText variant="micro">{awaiting ? "Results pending" : "EPS est."}</AppText>
        </>
      )}
      onPress={onPress}
      accessibilityLabel={`${event.ticker}, ${event.company_name}. Q${event.fiscal_quarter} earnings${hour ? `, ${hour}` : ""}. EPS estimate ${
        formatEps(event.eps_estimate)
      }${reported ? `, actual ${formatEps(event.eps_actual)}, ${o.text}` : awaiting ? ", results pending" : ""}.${
        insiders ? ` Insiders bought ${event.insider_buys_30d} times in the 30 days before.` : ""
      }`}
      testID={`earnings-row-${event.ticker}`}
    />
  );
});

const styles = themed(() => StyleSheet.create({
  insiderBadge: { flexDirection: "row", alignItems: "center", gap: 5 },
  insiderDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.buy },
  insiderText: { ...fonts.medium, fontSize: 13, color: colors.buy },
}));
