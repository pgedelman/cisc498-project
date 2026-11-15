import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import type { CompanySummary } from "../lib/api";
import { formatCompactCurrency, formatDay } from "../lib/format";
import { movesSpoken, type RecordRow, type RecordTrade, type TrackRecord as Record_, WINDOW_LABEL, WINDOWS, type Window } from "../lib/trackRecord";
import { colors, fonts, gutter, spacing, themed, card } from "../theme";
import { AppText } from "./AppText";
import { Collapsible } from "./Collapsible";
import { RowPressable, Touchable } from "./Touchable";
import { AmountText, changeLabel, Skeleton } from "./ui";

/** Buys on show before "Show earlier". */
const SHOWN = 6;

const HEADING: Record<Window, string> = { 1: "1 month", 3: "3 months", 6: "6 months" };

const moveColor = (move: number) => (move > 0 ? colors.buy : move < 0 ? colors.sell : colors.text);

/**
 * How the stock moved after someone's buys, on average: three columns (one,
 * three and six months later), each the average move in the serif and how
 * often the stock was higher. A window nothing is old enough for says "Not
 * yet", never a zero.
 */
export function RecordSummary({ record, pending }: { record: Record_; pending: boolean }) {
  return (
    <View style={styles.summary} testID="record-summary">
      {WINDOWS.map((w, i) => {
        const s = record.summary[w];
        const spoken = `${WINDOW_LABEL[w].spoken}: ${
          pending
            ? "loading"
            : s.average === null
              ? "not yet known"
              : `the stock moved ${changeLabel(s.average, 1)} on average, and was higher after ${s.up} of ${s.known} ${s.known === 1 ? "buy" : "buys"}`
        }.`;
        return (
          <View key={w} style={[styles.window, i > 0 && styles.windowRule]} accessible accessibilityLabel={spoken}>
            <AppText variant="eyebrow" numberOfLines={1}>{HEADING[w]}</AppText>
            {pending ? (
              <Skeleton width={70} height={28} radius={8} style={styles.figureSkeleton} />
            ) : s.average === null ? (
              <AppText style={[styles.figure, styles.unknown]} numberOfLines={1}>Not yet</AppText>
            ) : (
              <AppText style={[styles.figure, { color: moveColor(s.average) }]} numberOfLines={1} adjustsFontSizeToFit>
                {changeLabel(s.average, 1)}
              </AppText>
            )}
            <AppText variant="micro" numberOfLines={2}>
              {pending ? " " : s.average === null ? "not yet known" : `on average\nhigher ${s.up} of ${s.known}`}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

function Cell({ move, pending }: { move: number | null; pending: boolean }) {
  return (
    <View style={styles.cell}>
      {pending ? (
        <Skeleton width={40} height={12} />
      ) : move === null ? (
        <AppText variant="mono" numberOfLines={1}>not yet</AppText>
      ) : (
        <AppText style={[styles.move, { color: moveColor(move) }]} tabular numberOfLines={1}>{changeLabel(move, 1)}</AppText>
      )}
    </View>
  );
}

function Row<T extends RecordTrade>({
  row,
  company,
  pending,
  onOpen,
}: {
  row: RecordRow<T>;
  company?: CompanySummary | null;
  pending: boolean;
  onOpen?: (companyId: string) => void;
}) {
  const ticker = company?.ticker ?? "";
  return (
    <RowPressable
      onPress={onOpen ? () => onOpen(row.company_id) : undefined}
      disabled={!onOpen}
      style={styles.row}
      accessibilityRole={onOpen ? "button" : "summary"}
      accessibilityLabel={`Bought ${formatCompactCurrency(row.value)}${ticker ? ` of ${ticker}` : ""} on ${formatDay(row.day)}. ${pending ? "Loading what the stock did after." : movesSpoken(row.moves)}`}
      accessibilityHint={onOpen && ticker ? `Opens ${ticker}` : undefined}
      testID={`record-row-${row.day}`}
    >
      <View style={styles.bought}>
        <AppText variant="eyebrow" numberOfLines={1}>{[formatDay(row.day), ticker].filter(Boolean).join(" · ")}</AppText>
        <AmountText text={`+${formatCompactCurrency(row.value)}`} tone="buy" />
      </View>
      {WINDOWS.map((w) => <Cell key={w} move={row.moves[w]} pending={pending} />)}
    </RowPressable>
  );
}

/**
 * Every open-market buy, newest first, with the stock's move one, three and
 * six months after it. Six show; the rest open in place. A row opens the company.
 */
export function RecordRows<T extends RecordTrade>({
  record,
  companies,
  pending,
  onOpen,
}: {
  record: Record_<T>;
  companies: Record<string, CompanySummary | null | undefined>;
  pending: boolean;
  onOpen?: (companyId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const first = record.rows.slice(0, SHOWN);
  const rest = record.rows.slice(SHOWN);
  const render = (row: RecordRow<T>) => <Row key={row.id} row={row} company={companies[row.company_id]} pending={pending} onOpen={onOpen} />;
  return (
    <View testID="record-rows">
      <View style={styles.head} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <AppText variant="eyebrow" style={styles.bought}>Bought</AppText>
        {WINDOWS.map((w) => (
          <View key={w} style={styles.cell}>
            <AppText variant="eyebrow" numberOfLines={1}>{WINDOW_LABEL[w].short}</AppText>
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

const CELL = 62;

const styles = themed(() => StyleSheet.create({
  summary: { flexDirection: "row", gap: 8, marginHorizontal: gutter, marginTop: spacing.xs },
  // Each window is its own inset: the gap between them does what a rule used to.
  window: { flex: 1, gap: 3, minWidth: 0, backgroundColor: colors.surface, borderRadius: card.inset.radius, padding: 12 },
  windowRule: {},
  figure: { ...fonts.serif, fontSize: 32, lineHeight: 38, letterSpacing: -0.3, color: colors.text },
  unknown: { color: colors.textMuted },
  figureSkeleton: { marginVertical: 5 },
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
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: gutter,
    minHeight: 60,
    paddingVertical: 10,
  },
  bought: { flex: 1, minWidth: 0, gap: 3 },
  cell: { width: CELL, alignItems: "flex-end" },
  move: { ...fonts.monoMedium, fontSize: 13, lineHeight: 18 },
  more: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter, minHeight: 44 },
  moreText: { ...fonts.medium, fontSize: 14, color: colors.textSecondary },
}));
