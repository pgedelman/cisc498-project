/**
 * Under a company's Timeline: one row for each section that has a view of its
 * own (insider trades with the buying-vs-selling chart, earnings, the latest
 * filing, the funds, 5% holders and Congress), each a single line that says
 * what is inside ("Insider trades · 12 · net +$5.2M ›"). A section with
 * nothing in it has no row: one quiet line names them all instead. While a
 * row's data loads it holds the row's height, so nothing under it moves.
 *
 * Memoised, and fed only the company and the minute: a finger on the chart
 * above never redraws it.
 */

import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { memo, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useCompanyTransactions } from "../hooks/useCompany";
import { useCompanyCongress } from "../hooks/useCongress";
import { useCompanyEarnings } from "../hooks/useEarnings";
import { useCompanyFunds } from "../hooks/useFunds";
import { useCompanyReport } from "../hooks/useReports";
import { useCompanyStakes } from "../hooks/useStakes";
import { fetchCompanyTransactions, queryKeys } from "../lib/api";
import {
  type CompanySectionKey,
  congressSummary,
  countSummary,
  earningsSummary,
  emptyLine,
  filingSummary,
  SECTION_TITLE,
  summarySpoken,
  type SummaryPart,
  tradesSummary,
} from "../lib/companySummary";
import { dayOf } from "../lib/dates";
import { companyHolders } from "../lib/funds";
import { currentHolders } from "../lib/stakes";
import { colors, fonts, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { RowPressable } from "./Touchable";
import { RowDivider, Skeleton } from "./ui";

/** Every summary row is this tall (one line at the phone's usual text size), loading or loaded. */
export const SUMMARY_ROW_HEIGHT = 56;

type RowState = { key: CompanySectionKey; state: "loading" } | { key: CompanySectionKey; state: "error"; retry: () => void } | { key: CompanySectionKey; state: "ready"; parts: SummaryPart[] };

const toneColor = (tone: SummaryPart["tone"]) => (tone === "buy" ? colors.buy : tone === "sell" ? colors.sell : tone === "risk" ? colors.riskInk : undefined);

function SummaryRow({ row, highlighted, onPress }: { row: RowState; highlighted: boolean; onPress: () => void }) {
  const title = SECTION_TITLE[row.key];
  if (row.state === "loading") {
    return (
      <View style={styles.row} accessible accessibilityLabel={`${title}, loading`} accessibilityRole="progressbar" testID={`summary-${row.key}-loading`}>
        <AppText variant="body" numberOfLines={1} style={styles.text}>{title}</AppText>
        <Skeleton width={84} height={14} />
      </View>
    );
  }
  const parts: SummaryPart[] = row.state === "error" ? [{ text: "couldn't load, tap to retry" }] : row.parts;
  return (
    <RowPressable
      onPress={row.state === "error" ? row.retry : onPress}
      style={[styles.row, highlighted && styles.highlighted]}
      accessibilityRole="button"
      accessibilityLabel={summarySpoken(row.key, parts)}
      accessibilityHint={row.state === "error" ? "Tries again" : row.key === "filing" ? "Opens the report" : `Opens ${title.toLowerCase()}`}
      testID={`summary-${row.key}`}
    >
      <AppText variant="body" numberOfLines={2} style={styles.text}>
        {title}
        {parts.map((p, i) => (
          <Text key={i}>
            <Text style={styles.dot}>{" · "}</Text>
            {p.lead ? <Text style={styles.part}>{p.lead}</Text> : null}
            <Text style={[styles.part, p.mono && styles.mono, p.tone ? { color: toneColor(p.tone) } : null]}>{p.text}</Text>
          </Text>
        ))}
      </AppText>
      <Ionicons name={row.state === "error" ? "refresh" : "chevron-forward"} size={16} color={colors.textFaint} />
    </RowPressable>
  );
}

export interface CompanySummariesProps {
  companyId: string;
  now: number;
  /** Opened from an alert: the row to mark ("trades" for an insider trade, "earnings" for a report). */
  highlight?: "trades" | "earnings" | null;
  /** Where the marked row sits, from the top of this block, once it is drawn. */
  onHighlightLayout?: (y: number) => void;
  onOpen: (section: Exclude<CompanySectionKey, "filing">) => void;
  onOpenReport: (reportId: string) => void;
}

export const CompanySummaries = memo(function CompanySummaries({ companyId, now, highlight, onHighlightLayout, onOpen, onOpenReport }: CompanySummariesProps) {
  const today = dayOf(now);
  const keyTrades = useCompanyTransactions(companyId, "key", 200);
  // Only when there is no open-market trade: are there routine filings to show?
  const keyEmpty = !!keyTrades.data && keyTrades.data.length === 0;
  const allFilings = useQuery({
    queryKey: [...queryKeys.companyTransactions(companyId, "all"), 15],
    queryFn: () => fetchCompanyTransactions(companyId, "all", 15),
    enabled: keyEmpty,
  });
  const earnings = useCompanyEarnings(companyId);
  const report = useCompanyReport(companyId);
  const funds = useCompanyFunds(companyId);
  const stakes = useCompanyStakes(companyId);
  const congress = useCompanyCongress(companyId);

  const holders = useMemo(() => companyHolders(funds.data ?? []), [funds.data]);
  const stakeHolders = useMemo(() => currentHolders(stakes.data ?? []), [stakes.data]);

  const rows: RowState[] = [];
  const empty: CompanySectionKey[] = [];
  /** A core section: held open while it loads, a retry when it failed, the quiet line when empty. */
  const core = (key: CompanySectionKey, q: { isPending: boolean; isLoadingError: boolean; refetch: () => unknown }, parts: () => SummaryPart[] | null) => {
    if (q.isPending) rows.push({ key, state: "loading" });
    else if (q.isLoadingError) rows.push({ key, state: "error", retry: () => void q.refetch() });
    else {
      const p = parts();
      if (p) rows.push({ key, state: "ready", parts: p });
      else empty.push(key);
    }
  };
  core("trades", keyEmpty ? { ...allFilings, isPending: allFilings.isPending && allFilings.fetchStatus !== "idle" } : keyTrades, () => tradesSummary(keyTrades.data ?? [], allFilings.data?.length ?? 0, today));
  core("earnings", earnings, () => earningsSummary(earnings.data ?? [], today));
  core("filing", report, () => filingSummary(report.data));
  /** The followed-fund, stake and Congress sections: absent while loading, when they failed and before the backend has them, as they always were. */
  const extra = (key: CompanySectionKey, q: { data?: unknown; notSwitchedOn: boolean }, parts: SummaryPart[] | null) => {
    if (!q.data || q.notSwitchedOn) return;
    if (parts) rows.push({ key, state: "ready", parts });
    else empty.push(key);
  };
  extra("funds", funds, countSummary(holders.length, "fund", "funds"));
  extra("stakes", stakes, countSummary(stakeHolders.length, "holder", "holders"));
  extra("congress", congress, congressSummary(congress.data ?? []));

  const quiet = emptyLine(empty);
  if (!rows.length && !quiet) return null;
  return (
    <View style={styles.block} testID="company-summaries">
      {rows.map((row, i) => (
        <View key={row.key} onLayout={row.key === highlight && onHighlightLayout ? (e) => onHighlightLayout(e.nativeEvent.layout.y) : undefined}>
          {i > 0 ? <RowDivider /> : null}
          <SummaryRow
            row={row}
            highlighted={row.key === highlight}
            onPress={() => {
              if (row.key === "filing") {
                if (report.data) onOpenReport(report.data.id);
              } else onOpen(row.key);
            }}
          />
        </View>
      ))}
      {quiet ? (
        <AppText variant="caption" style={[styles.quiet, rows.length ? styles.quietAfter : null]} testID="summary-empty">
          {quiet}
        </AppText>
      ) : null}
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  block: { paddingTop: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: gutter, minHeight: SUMMARY_ROW_HEIGHT, paddingVertical: 10 },
  // Opened from an alert: a brass rule down the row's edge, never a tint behind its figures.
  highlighted: { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: gutter - 3 },
  text: { flex: 1, minWidth: 0 },
  dot: { color: colors.textMuted },
  part: { color: colors.textSecondary },
  mono: { ...fonts.mono, fontSize: 13 },
  quiet: { paddingHorizontal: gutter, paddingTop: spacing.md },
  quietAfter: { paddingTop: spacing.lg },
}));
