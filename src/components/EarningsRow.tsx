import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { awaitingResults, type EarningsEvent, earningsOutcome, formatEps, formatSurpriseShort, HOUR_LABEL } from "../lib/earnings";
import { formatUsualMove, hourWords, type InsidersBefore, insiderWords, recordWords, type TrackRecord, type UsualMove } from "../lib/earningsInsight";
import { formatCompactCurrency } from "../lib/format";
import { shortCompany } from "../lib/headline";
import { trackSentence } from "./EarningsTrack";
import { colors, fonts, themed, typeScale } from "../theme";
import { AppText } from "./AppText";
import { StockRow } from "./StockRow";
import { changeLabel, Skeleton } from "./ui";

const OUTCOME = () => ({
  beat: { text: "Beat", color: colors.buy },
  miss: { text: "Miss", color: colors.sell },
  inline: { text: "In line", color: colors.textSecondary },
  pending: { text: "", color: colors.textMuted },
}) as const;

/**
 * A record against estimates as one short phrase: "Beat 3 of last 4" (or "of
 * 3 recent" when a quarter had no estimate). The misses and in-lines are in
 * the company's earnings history, a tap away; null under two measured quarters.
 */
export function recordPhrase(record: TrackRecord | null | undefined): string | null {
  const words = recordWords(record);
  return words ? words.parts[0].text.replace(/^Beat estimates /, "Beat ") : null;
}

/**
 * The one line of context under an upcoming report, in words: insiders who
 * bought before it (green: it is insiders buying), else the record in one
 * muted phrase, then, for a stock that moves a lot on its reports, "usually
 * moves ±9%". Nothing when there is nothing to say; a quiet bar while it loads.
 */
function ContextLine({ insiders, buys30d, record, bigMove, loading }: { insiders?: InsidersBefore | null; buys30d: number; record: TrackRecord | null; bigMove?: UsualMove | null; loading?: boolean }) {
  const bought = insiderWords(insiders, buys30d);
  const words = bought ? null : recordPhrase(record);
  const moves = bigMove ? `usually moves ${formatUsualMove(bigMove.average)}` : null;
  if (!bought && !words && !moves) {
    return loading ? (
      <View style={styles.placeholder} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="earnings-context-loading">
        <Skeleton width={150} height={10} radius={5} />
      </View>
    ) : null;
  }
  const rest = [words, moves].filter(Boolean).join(" · ");
  return (
    <AppText style={styles.context} numberOfLines={1} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={bought ? "earnings-context-insiders" : "earnings-context-record"}>
      {bought ? <AppText style={[styles.context, styles.bought]}>{bought}</AppText> : null}
      {bought && moves ? ` · ${moves}` : rest}
    </AppText>
  );
}

/**
 * One company's earnings, every row in the same style: the ticker in bold, the
 * company muted under it with its size and when in the day it reports, the
 * EPS estimate at the right with a small "est." under it, and one line of
 * context. Once reported: beat or miss by how much at the right (the row's one
 * colour) and how the stock moved the next session, muted. A company whose
 * date has passed without a stored result says "pending" under its estimate.
 */
export const EarningsRow = memo(function EarningsRow({
  event,
  move,
  today,
  when,
  record,
  bigMove,
  insiders,
  contextLoading,
  onPress,
}: {
  event: EarningsEvent;
  /** Kept for older callers: every row is drawn in the same style, the ticker leading. */
  lead?: boolean;
  /** On the Earnings tab: the record and insider buys behind the context line are still loading. */
  contextLoading?: boolean;
  /**
   * On the Earnings tab: when in the day it reports, in words ("After the
   * close"), on the second line, or null when a heading above already says
   * it. The row then names the company and its size, and carries one line of
   * context (insiders who bought, else its record against estimates).
   * Undefined elsewhere (Today): the hour leads the second line.
   */
  when?: string | null;
  /** The last eight quarters against estimates. */
  record?: TrackRecord | null;
  /** Set only when the stock usually moves a lot after reports. */
  bigMove?: UsualMove | null;
  /** Open-market purchases in the 90 days before the report (replaces the 30-day count when known). */
  insiders?: InsidersBefore | null;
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
  const buyers = insiders ? insiders.buyers : 0;
  const awaiting = today !== undefined && awaitingResults(event, today);
  const tab = when !== undefined;
  const size = event.market_cap ? formatCompactCurrency(event.market_cap) : null;
  const name = shortCompany(event.company_name, event.ticker);
  const second = (tab ? [name, size, when] : [name, hour]).filter(Boolean).join(" · ");
  // Off the tab (Today), only insider buying earns a third line, in words and green.
  const shelfInsiders = !tab && !reported ? insiderWords(insiders, event.insider_buys_30d) : null;
  return (
    <StockRow
      ticker={event.ticker}
      name={event.company_name}
      logoUrl={event.logo_url}
      subtitle={second || event.company_name}
      footer={
        tab && !reported ? (
          <ContextLine insiders={insiders} buys30d={event.insider_buys_30d} record={record ?? null} bigMove={bigMove} loading={contextLoading} />
        ) : shelfInsiders ? (
          <AppText style={[styles.context, styles.bought]} numberOfLines={1} testID="earnings-context-insiders">{shelfInsiders}</AppText>
        ) : undefined
      }
      right={reported ? (
        <>
          <AppText variant="figure" color={o.color} tabular>
            {o.text}{outcome === "inline" ? "" : formatSurpriseShort(event.eps_surprise_pct)}
          </AppText>
          <AppText variant="micro" tabular>
            {move !== undefined && move !== null ? `Stock ${changeLabel(move, 1)}` : `${formatEps(event.eps_actual)} vs ${formatEps(event.eps_estimate)}`}
          </AppText>
        </>
      ) : (
        <>
          <AppText variant="figure" tabular color={awaiting ? colors.textSecondary : undefined}>{formatEps(event.eps_estimate)}</AppText>
          <AppText variant="micro">{awaiting ? "est. · pending" : "est."}</AppText>
        </>
      )}
      onPress={onPress}
      accessibilityLabel={tab ? `${event.ticker}, ${event.company_name}${size ? `, worth ${size}` : ""}. Reports ${hourWords(event.hour)}. EPS estimate ${
        formatEps(event.eps_estimate)
      }${awaiting ? ", results pending" : ""}.${trackSentence(insiders, event.insider_buys_30d, record ?? null, bigMove)}` : `${event.ticker}, ${event.company_name}. Q${event.fiscal_quarter} earnings${hour ? `, ${hour}` : ""}. EPS estimate ${
        formatEps(event.eps_estimate)
      }${reported ? `, actual ${formatEps(event.eps_actual)}, ${o.text}` : awaiting ? ", results pending" : ""}.${
        reported && move !== undefined && move !== null ? ` The stock moved ${changeLabel(move, 1)} the next session.` : ""
      }${
        insiders && buyers > 0
          ? ` ${buyers} ${buyers === 1 ? "insider" : "insiders"} bought shares on the open market in the 90 days before.`
          : !insiders && event.insider_buys_30d > 0
            ? ` Insiders bought ${event.insider_buys_30d} times in the 30 days before.`
            : ""
      }`}
      testID={`earnings-row-${event.ticker}`}
    />
  );
});

const styles = themed(() => StyleSheet.create({
  context: { ...typeScale.small, color: colors.textMuted, marginTop: 2 },
  bought: { ...fonts.medium, color: colors.buy },
  placeholder: { height: typeScale.small.lineHeight, justifyContent: "center", marginTop: 2 },
}));
