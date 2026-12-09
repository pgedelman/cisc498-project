import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import type { CompanySummary } from "../lib/api";
import { daysBetween, shortDay } from "../lib/dates";
import { formatCompactCurrency } from "../lib/format";
import {
  type DecisionResult,
  decisionSpoken,
  type InsiderResults,
  judgedWindow,
  MAX_GAP_DAYS,
  MIN_DECISIONS,
  pendingShort,
  recordSentence,
  RESULT_WINDOW_LABEL,
  RESULT_WINDOWS,
  type ResultTrade,
  type ResultWindow,
  soFarWords,
  tooFewWords,
  type WindowResult,
} from "../lib/insiderResults";
import { colors, fonts, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Collapsible } from "./Collapsible";
import { RowPressable, Touchable } from "./Touchable";
import { AmountText, changeLabel, Skeleton } from "./ui";

/** Buys on show before "Show earlier". */
const SHOWN = 6;

const moveColor = (move: number) => (move > 0 ? colors.buy : move < 0 ? colors.sell : colors.text);

/**
 * The record in one sentence ("Beat the market in 7 of 9 buys after 90 days,
 * by 6% on average.") with, under it, the three windows: how far the buys
 * beat (or trailed) the S&P 500 on average and in how many. Below
 * `MIN_DECISIONS` measured buys it says plainly that there are too few.
 */
export function RecordVerdict({ results, pending }: { results: InsiderResults; pending: boolean }) {
  if (pending) {
    return (
      <View style={styles.verdict} accessible accessibilityLabel="Loading the results" accessibilityRole="progressbar">
        <Skeleton width="92%" height={20} />
        <Skeleton width="60%" height={20} style={styles.gap8} />
      </View>
    );
  }
  const sentence = recordSentence(results.windows);
  if (!sentence) {
    const [head, ...rest] = tooFewWords(results.windows, results.rows.length).split(". ");
    return (
      <View style={styles.verdict} accessible testID="record-too-few">
        <AppText variant="story">{`${head}.`}</AppText>
        {rest.length ? <AppText variant="caption" style={styles.gap8}>{rest.join(". ")}</AppText> : null}
      </View>
    );
  }
  const judged = judgedWindow(results.windows);
  return (
    <View testID="record-summary">
      <AppText variant="story" style={styles.verdict} accessibilityRole="summary">{sentence}</AppText>
      <View style={styles.tiles}>
        {RESULT_WINDOWS.map((w) => {
          const t = results.windows[w];
          const enough = t.measured >= MIN_DECISIONS && t.averageExcess !== null;
          const spoken = enough
            ? `${RESULT_WINDOW_LABEL[w].short}: ${changeLabel(t.averageExcess!, 1)} against the S&P 500 on average; beat it in ${t.beat} of ${t.measured}.`
            : `${RESULT_WINDOW_LABEL[w].short}: ${t.measured === 0 ? "no results yet" : `only ${t.measured} measured, too few to judge`}.`;
          return (
            <View key={w} style={[styles.tile, w === judged && styles.tileJudged]} accessible accessibilityLabel={spoken}>
              <AppText variant="eyebrow" numberOfLines={1} color={w === judged ? colors.accent : undefined}>{RESULT_WINDOW_LABEL[w].short}</AppText>
              {enough ? (
                <AppText style={[styles.tileFigure, { color: moveColor(t.averageExcess!) }]} numberOfLines={1} adjustsFontSizeToFit>
                  {changeLabel(t.averageExcess!, 1)}
                </AppText>
              ) : (
                <AppText style={[styles.tileFigure, styles.muted]} numberOfLines={1} adjustsFontSizeToFit>{t.measured === 0 ? "Not yet" : "Too few"}</AppText>
              )}
              <AppText variant="micro" numberOfLines={2}>
                {enough ? `vs. S&P 500\nbeat it ${t.beat} of ${t.measured}` : t.measured === 0 ? "no results\nso far" : `${t.measured} so far,\nneeds ${MIN_DECISIONS}`}
              </AppText>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Cell({ result, today, pending }: { result: WindowResult; today: string; pending: boolean }) {
  if (pending) return <View style={styles.cell}><Skeleton width={44} height={12} /></View>;
  if (result.status === "pending") {
    return (
      <View style={styles.cell}>
        <AppText variant="mono" numberOfLines={1} style={styles.muted}>{pendingShort(result.dueDay, today)}</AppText>
      </View>
    );
  }
  if (result.status === "missing") {
    return (
      <View style={styles.cell}>
        <AppText variant="mono" numberOfLines={1} style={styles.muted}>no prices</AppText>
      </View>
    );
  }
  return (
    <View style={styles.cell}>
      <AppText style={[styles.move, { color: moveColor(result.stock) }]} tabular numberOfLines={1}>{changeLabel(result.stock, 1)}</AppText>
      {result.market !== null ? (
        <AppText variant="mono" numberOfLines={1} style={styles.market}>{`S&P ${changeLabel(result.market, 1)}`}</AppText>
      ) : null}
    </View>
  );
}

/** "SEP 29 – OCT 2" for a spree, "OCT 13" for one day. */
const daysLabel = (row: DecisionResult, today: string) =>
  row.lastDay !== row.day ? `${shortDay(row.day, today)} – ${shortDay(row.lastDay, today)}` : shortDay(row.day, today);

function Row({
  row,
  company,
  pending,
  today,
  latestDay,
  onOpen,
}: {
  row: DecisionResult;
  company?: CompanySummary | null;
  pending: boolean;
  today: string;
  latestDay: string | null;
  onOpen?: (companyId: string) => void;
}) {
  const ticker = company?.ticker ?? "";
  const soFar = row.soFar ? soFarWords(row.soFar) : null;
  // A stock whose prices stopped (delisted, no longer covered) says where its result ends.
  const stale = row.soFar && latestDay && daysBetween(row.soFar.endDay, latestDay) > MAX_GAP_DAYS ? `, to ${shortDay(row.soFar.endDay, today)}, its last close on record` : "";
  return (
    <RowPressable
      onPress={onOpen ? () => onOpen(row.company_id) : undefined}
      disabled={!onOpen}
      style={styles.row}
      accessibilityRole={onOpen ? "button" : "summary"}
      accessibilityLabel={`Bought ${formatCompactCurrency(row.value)}${ticker ? ` of ${ticker}` : ""} ${row.lastDay !== row.day ? `from ${shortDay(row.day, today)} to ${shortDay(row.lastDay, today)}` : `on ${shortDay(row.day, today)}`}. ${pending ? "Loading the results." : decisionSpoken(row, today)}`}
      accessibilityHint={onOpen && ticker ? `Opens ${ticker}` : undefined}
      testID={`record-row-${row.day}`}
    >
      <View style={styles.rowHead}>
        <AppText variant="eyebrow" numberOfLines={1} style={styles.flex}>{[daysLabel(row, today), ticker].filter(Boolean).join(" · ")}</AppText>
        <AmountText text={`+${formatCompactCurrency(row.value)}`} tone="buy" />
      </View>
      {pending ? (
        <Skeleton width="70%" height={14} style={styles.gap6} />
      ) : soFar ? (
        <AppText variant="body" style={styles.soFar} numberOfLines={2}>
          <AppText variant="body" color={moveColor(row.soFar!.stock)} style={styles.soFarStock}>{soFar.stock}</AppText>
          {soFar.market ? <AppText variant="body" color={colors.textSecondary}>{` · ${soFar.market}`}</AppText> : null}
          {stale ? <AppText variant="body" color={colors.textSecondary}>{stale}</AppText> : null}
        </AppText>
      ) : (
        <AppText variant="body" color={colors.textSecondary} style={styles.soFar}>
          {row.entry ? "Bought on the latest close: no result yet" : "No daily prices for this buy"}
        </AppText>
      )}
      <View style={styles.cells}>
        {RESULT_WINDOWS.map((w) => <Cell key={w} result={row.windows[w]} today={today} pending={pending} />)}
      </View>
    </RowPressable>
  );
}

/**
 * Every buy (a spree counts once), newest first: the result so far against
 * the S&P 500, then the stock after 30, 90 and 365 days with the market
 * beside it, or when that result is due. Six show; the rest open in place.
 */
export function RecordRows<T extends ResultTrade>({
  results,
  companies,
  pending,
  today,
  onOpen,
}: {
  results: InsiderResults<T>;
  companies: Record<string, CompanySummary | null | undefined>;
  pending: boolean;
  today: string;
  onOpen?: (companyId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const first = results.rows.slice(0, SHOWN);
  const rest = results.rows.slice(SHOWN);
  const render = (row: DecisionResult<T>) => (
    <Row key={row.id} row={row} company={companies[row.company_id]} pending={pending} today={today} latestDay={results.latestDay} onOpen={onOpen} />
  );
  return (
    <View testID="record-rows">
      <View style={styles.head} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {RESULT_WINDOWS.map((w: ResultWindow) => (
          <View key={w} style={styles.cell}>
            <AppText variant="eyebrow" numberOfLines={1}>{RESULT_WINDOW_LABEL[w].short}</AppText>
          </View>
        ))}
      </View>
      {first.map(render)}
      {rest.length ? (
        <>
          <Collapsible open={open}>{rest.map(render)}</Collapsible>
          <Touchable
            onPress={() => setOpen((v) => !v)}
            haptic="tick"
            style={styles.more}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            testID="record-more"
          >
            <AppText style={styles.moreText}>{open ? "Show fewer" : `Show ${rest.length} earlier`}</AppText>
            <Ionicons name={open ? "chevron-up" : "chevron-down"} size={15} color={colors.textMuted} />
          </Touchable>
        </>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap6: { marginTop: 6 },
  gap8: { marginTop: 8 },
  muted: { color: colors.textMuted },
  verdict: { marginHorizontal: gutter, marginTop: spacing.xs },
  tiles: { flexDirection: "row", gap: 8, marginHorizontal: gutter, marginTop: spacing.lg },
  // Three windows side by side on the page, no box: the one the sentence talks about carries a brass label.
  tile: { flex: 1, gap: 3, minWidth: 0, paddingVertical: 4 },
  tileJudged: {},
  tileFigure: { ...fonts.serif, fontSize: 24, lineHeight: 28, color: colors.text },
  head: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: gutter,
    marginTop: spacing.xl,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  row: {
    paddingHorizontal: gutter,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  soFar: { marginTop: 6, fontSize: 15, lineHeight: 21 },
  soFarStock: { ...fonts.medium, fontSize: 15, lineHeight: 21 },
  cells: { flexDirection: "row", marginTop: 10 },
  cell: { flex: 1, minWidth: 0, gap: 2 },
  move: { ...fonts.monoMedium, fontSize: 15, lineHeight: 21 },
  market: { fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  more: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter, minHeight: 44 },
  moreText: { ...fonts.medium, fontSize: 15, lineHeight: 21, color: colors.textSecondary },
}));
