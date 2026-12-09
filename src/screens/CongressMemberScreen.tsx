import { Ionicons } from "@expo/vector-icons";
import { dayOf, dayWord, dayWordInline } from "../lib/dates";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { memo, useCallback, useMemo, useState } from "react";
import { FlatList, Linking, RefreshControl, StyleSheet, View } from "react-native";
import { MemberPhoto } from "../components/MemberPhoto";
import { AppText } from "../components/AppText";
import { useHeaderSpace } from "../components/Frosted";
import { CongressRow } from "../components/CongressRow";
import { Disclaimer } from "../components/Disclaimer";
import { PhraseText } from "../components/Lead";
import { Rise, useEntrance } from "../components/Rise";
import { SeeAll, firstRows } from "../components/SeeAll";
import { InsiderSkeleton } from "../components/Skeletons";
import { EmptyState, ErrorState } from "../components/StateViews";
import { StockRow } from "../components/StockRow";
import { RowPressable } from "../components/Touchable";
import { RowDivider, useBottomSpace } from "../components/ui";
import { blockGap, DetailHeader, sectionGap } from "../components/DetailSection";
import { DelayStrip, SplitBar, type SplitPart, StatFigure, StatFigures } from "../components/viz";
import { useCongressMember } from "../hooks/useCongress";
import { useBound } from "../hooks/useBound";
import { useNow } from "../hooks/useNow";
import {
  buySellCount,
  type CongressFiling,
  type CongressTrade,
  filingDelay,
  filingLine,
  memberLead,
  memberLine,
  memberSummary,
  REPORTING_LIMIT_DAYS,
  totalRange,
} from "../lib/congress";
import { MEMBER_TRADES_LIMIT } from "../lib/congressApi";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { formatShortDay } from "../lib/format";
import { countWord } from "../lib/headline";
import type { AppStackParamList } from "../navigation/types";
import { colors, gutter, spacing, themed } from "../theme";
import { HeroTargetMark, heroKey } from "../components/HeroFlight";

type Props = NativeStackScreenProps<AppStackParamList, "CongressMember">;

/** Companies and filings shown before "See all" (every trade shows eight). */
const COMPANIES_SHOWN = 5;
const FILINGS_SHOWN = 4;

/**
 * What a member's "other" trades are, said once above the list they sit in:
 * options, bonds, funds and exchanges are listed (and tagged) but are in
 * neither count of the sentence at the top.
 */
export function otherTradesNote(other: number): string | null {
  if (other <= 0) return null;
  const many = other !== 1;
  return `${countWord(other)} of these ${many ? "are" : "is"} not ${many ? "plain stock buys or sales" : "a plain stock buy or sale"} (an option, a bond, a fund or an exchange), so ${many ? "they are" : "it is"} not in the counts above.`;
}

/** One report: the day it was filed and what it holds; opens the original PDF. */
function FilingRow({ filing }: { filing: CongressFiling }) {
  const read = filing.status === "parsed";
  return (
    <RowPressable
      onPress={() => Linking.openURL(filing.source_url)}
      style={styles.filing}
      accessibilityRole="link"
      accessibilityLabel={`Report filed ${formatShortDay(filing.filed_date)}, ${filingLine(filing)}`}
      accessibilityHint="Opens the original filing"
      testID={`congress-filing-${filing.doc_id}`}
    >
      <View style={styles.filingText}>
        <AppText variant="bodyStrong" numberOfLines={1}>{`Filed ${formatShortDay(filing.filed_date)}`}</AppText>
        <AppText variant="caption" color={read ? colors.textMuted : colors.textSecondary}>{filingLine(filing)}</AppText>
      </View>
      <AppText variant="mono" tabular style={styles.filingId}>{`NO. ${filing.doc_id}`}</AppText>
      <Ionicons name="open-outline" size={16} color={colors.textFaint} />
    </RowPressable>
  );
}

/**
 * One member of Congress: who they are, a sentence on what they reported and
 * how quickly, the totals as ranges, the companies they trade most, the
 * original reports (each opens the PDF, including the ones that could not be
 * read), and every trade the app holds, newest first.
 */
/** One trade in the member's list, memoised with its tap bound here. */
const MemberTradeRow = memo(function MemberTradeRow({ trade, now, onOpen }: { trade: CongressTrade; now: number; onOpen: ((trade: CongressTrade) => void) | null }) {
  const press = useBound(trade, onOpen);
  return <CongressRow trade={trade} now={now} variant="member" onPress={press} />;
});

export function CongressMemberScreen({ route, navigation }: Props) {
  // On an iPhone the header is frosted and the page starts under it: what does not scroll starts below it.
  const headerSpace = useHeaderSpace();
  const { memberId } = route.params;
  const now = useNow();
  const bottomSpace = useBottomSpace();
  const { member, trades, filings, notSwitchedOn } = useCongressMember(memberId);
  const rows = useMemo(() => trades.data ?? [], [trades.data]);
  const summary = useMemo(() => memberSummary(rows), [rows]);
  // Days from each trade to its report, for the strip: worked out once per list, not on every tick of the clock.
  const delays = useMemo(() => rows.map(filingDelay), [rows]);
  const enter = useEntrance(`congress-member-${memberId}`, !member.isPending && !trades.isPending);
  const [allCompanies, setAllCompanies] = useState(false);
  const [allFilings, setAllFilings] = useState(false);
  const [allTrades, setAllTrades] = useState(false);
  const tradeList = firstRows(rows, allTrades);
  const openCompany = useCallback(
    (t: Pick<CongressTrade, "company">) => {
      if (t.company) navigation.navigate("CompanyDetail", { companyId: t.company.id, ticker: t.company.ticker });
    },
    [navigation],
  );

  const retry = () => {
    member.refetch();
    trades.refetch();
    filings.refetch();
  };

  if (notSwitchedOn) {
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        <EmptyState
          label="Not switched on yet"
          title="Congress trades aren't switched on yet"
          message="The backend that collects the trades members of Congress report has not been set up for this project yet."
        />
      </View>
    );
  }
  if (waitingForConnection(member) || waitingForConnection(trades)) {
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        <ErrorState message={OFFLINE_MESSAGE} onRetry={retry} />
      </View>
    );
  }
  if (member.isPending || trades.isPending) return <InsiderSkeleton />;
  if (member.isLoadingError || trades.isLoadingError) {
    const error = member.error ?? trades.error;
    const missing = (error as { status?: number } | null)?.status === 404;
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        {missing ? (
          <EmptyState label="No match" title="This member isn't in the app's records" message="The app holds members of the House who have filed a transaction report." />
        ) : (
          <ErrorState message={errorMessage(error)} onRetry={retry} />
        )}
      </View>
    );
  }

  const person = member.data;
  const reports = filings.data ?? [];
  const unread = reports.filter((f) => f.status !== "parsed").length;
  const companies = allCompanies ? summary.companies : summary.companies.slice(0, COMPANIES_SHOWN);
  const shownFilings = allFilings ? reports : reports.slice(0, FILINGS_SHOWN);
  // The sentence's two counts as one bar, with what each side came to under its end (ranges, as filed).
  const split: SplitPart[] = [
    ...(summary.buys.length ? [{ value: summary.buys.length, name: "bought", tone: "buy" as const, figure: totalRange(summary.buys) }] : []),
    ...(summary.sells.length ? [{ value: summary.sells.length, name: "sold", tone: "sell" as const, figure: totalRange(summary.sells) }] : []),
  ];
  const splitSpoken = [
    summary.buys.length ? `Stock buys: ${totalRange(summary.buys)} in all.` : null,
    summary.sells.length ? `Stock sales: ${totalRange(summary.sells)} in all.` : null,
  ].filter(Boolean).join(" ");
  const latestReport = person.last_filed ? dayWord(person.last_filed, dayOf(now)) : summary.lastFiled ? formatShortDay(summary.lastFiled, now) : null;
  const typical = summary.typicalDelay;
  const other = otherTradesNote(summary.other);

  const header = (
    <View>
      <Rise enter={enter} index={0} style={styles.hero}>
        {/* Where a portrait tapped in a row lands. */}
        <HeroTargetMark heroKey={heroKey("member", route.params.memberId)} size={84} draw={(size) => <MemberPhoto member={person} size={size} />} />
        <AppText variant="headline" accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.name} testID="congress-member-name">
          {person.full_name}
        </AppText>
        <AppText variant="body" color={colors.textSecondary} style={styles.seat}>{memberLine(person)}</AppText>
        {/* What they reported, then its picture: the two counts as one bar, each side's total (a range, as filed) under its end. */}
        <PhraseText phrase={memberLead(summary, { delay: false })} variant="story" style={styles.story} />
        {split.length ? <SplitBar parts={split} labels accessibilityLabel={splitSpoken} style={styles.split} testID="congress-member-split" /> : null}
      </Rise>

      {/* How quickly they report, which the sentence used to say in words: every trade as a dot along the days it took. */}
      {summary.measured > 0 ? (
        <Rise enter={enter} index={1} style={styles.section}>
          <DetailHeader title="How late they file" right={<AppText variant="tag">{`${summary.measured} ${summary.measured === 1 ? "trade" : "trades"}`}</AppText>} />
          <View style={styles.padded} testID="congress-member-delays">
            <DelayStrip days={delays} limit={REPORTING_LIMIT_DAYS} />
            <StatFigures style={styles.figures}>
              {typical !== null ? <StatFigure value={typical === 0 ? "Same day" : typical} unit={typical === 0 ? undefined : typical === 1 ? "day" : "days"} label="Typical wait to file" /> : null}
              <StatFigure value={summary.late} unit={`of ${summary.measured}`} label={`Filed after ${REPORTING_LIMIT_DAYS} days`} tone={summary.late > 0 ? "warning" : "ink"} />
              {latestReport ? <StatFigure value={latestReport} label="Latest report" /> : null}
            </StatFigures>
          </View>
        </Rise>
      ) : rows.length > 0 ? (
        <Rise enter={enter} index={1} style={styles.section}>
          <DetailHeader title="How late they file" />
          <AppText variant="caption" style={styles.padded}>Not known: no trade here has a day that fits the day of its report.</AppText>
        </Rise>
      ) : null}

      {summary.companies.length ? (
        <Rise enter={enter} index={2} style={styles.section}>
          <DetailHeader title="Most traded" right={<AppText variant="tag">{`${summary.companies.length} ${summary.companies.length === 1 ? "company" : "companies"}`}</AppText>} />
          {companies.map((c, i) => (
            <View key={c.key}>
              {i > 0 ? <RowDivider /> : null}
              <StockRow
                ticker={c.ticker ?? c.label}
                name={c.company?.company_name ?? c.label}
                logoUrl={c.company?.logo_url}
                meta={`${buySellCount(c.buys, c.sells)} · last ${dayWordInline(c.latest, dayOf(now))}`}
                right={<AppText variant="figure" tabular color={colors.textSecondary} numberOfLines={1}>{totalRange(c.rows)}</AppText>}
                onPress={c.company ? () => openCompany(c) : undefined}
                accessibilityLabel={`${c.label}: ${buySellCount(c.buys, c.sells)}, ${totalRange(c.rows)} in all`}
                testID={`congress-company-${c.ticker ?? c.key}`}
              />
            </View>
          ))}
          {summary.companies.length > COMPANIES_SHOWN && !allCompanies ? (
            <SeeAll count={summary.companies.length} label="companies" onPress={() => setAllCompanies(true)} testID="congress-see-all-companies" />
          ) : null}
        </Rise>
      ) : null}

      <View style={styles.section}>
        <DetailHeader
          title="Original filings"
          right={<AppText variant="tag">{reports.length ? `${reports.length} report${reports.length === 1 ? "" : "s"}` : ""}</AppText>}
        />
        {filings.isPending ? null : filings.isLoadingError ? (
          <ErrorState compact message={errorMessage(filings.error)} onRetry={() => filings.refetch()} />
        ) : reports.length === 0 ? (
          <AppText variant="caption" style={styles.padded}>No reports on record.</AppText>
        ) : (
          <>
            {shownFilings.map((f, i) => (
              <View key={f.id}>
                {i > 0 ? <RowDivider /> : null}
                <FilingRow filing={f} />
              </View>
            ))}
            {reports.length > FILINGS_SHOWN && !allFilings ? <SeeAll count={reports.length} label="reports" onPress={() => setAllFilings(true)} testID="congress-see-all-filings" /> : null}
            {unread > 0 ? (
              <AppText variant="micro" style={styles.footnote}>
                {`${unread} of these ${unread === 1 ? "was" : "were"} filed on paper. A scanned page cannot be read by machine, so ${unread === 1 ? "its trades are" : "their trades are"} not in the lists here: open the original to see them.`}
              </AppText>
            ) : null}
          </>
        )}
      </View>

      <View style={styles.section}>
        <DetailHeader
          title="Every trade"
          right={<AppText variant="tag">{rows.length >= MEMBER_TRADES_LIMIT ? `Newest ${rows.length}` : `${rows.length} on record`}</AppText>}
        />
        {rows.length === 0 ? (
          <AppText variant="caption" style={styles.padded}>
            {unread > 0 ? "Nothing readable yet: this member's reports were filed on paper." : "No trades on record."}
          </AppText>
        ) : other ? (
          // Options, bonds, funds and exchanges are in the list (tagged), and in neither count at the top.
          <AppText variant="caption" style={[styles.padded, styles.listNote]} testID="congress-member-other">{other}</AppText>
        ) : null}
      </View>
    </View>
  );

  return (
    <FlatList<CongressTrade>
      contentInsetAdjustmentBehavior="automatic"
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: bottomSpace }}
      data={tradeList.rows as CongressTrade[]}
      keyExtractor={(t) => t.id}
      ListHeaderComponent={header}
      ItemSeparatorComponent={RowDivider}
      renderItem={({ item }) => <MemberTradeRow trade={item} now={now} onOpen={item.company ? openCompany : null} />}
      maxToRenderPerBatch={8}
      windowSize={9}
      removeClippedSubviews
      ListFooterComponent={
        <View>
          {tradeList.more ? <SeeAll count={rows.length} label="trades" onPress={() => setAllTrades(true)} testID="congress-see-all-trades" /> : null}
          <View style={styles.foot}>
          <AppText variant="micro">
            From the Periodic Transaction Reports this member filed with the Clerk of the House. Amounts are the ranges the law asks for; totals add the low ends and the high ends and are ranges too. A report can cover a spouse's or a dependent child's account.
          </AppText>
          <Disclaimer />
          </View>
        </View>
      }
      refreshControl={<RefreshControl refreshing={trades.isRefetching} onRefresh={retry} tintColor={colors.textMuted} />}
      initialNumToRender={12}
    />
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { backgroundColor: colors.background },
  stateScreen: { flex: 1, backgroundColor: colors.background },
  hero: { paddingHorizontal: gutter, paddingTop: spacing.sm },
  name: { marginTop: spacing.lg },
  seat: { marginTop: spacing.sm },
  story: { marginTop: 14 },
  // The picture of the sentence, right under it.
  split: { marginTop: 10 },
  // The page's headline figures, a block under the strip they sum up.
  figures: { marginTop: blockGap + spacing.sm },
  section: { paddingTop: sectionGap },
  padded: { paddingHorizontal: gutter },
  listNote: { marginBottom: spacing.sm },
  filing: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: gutter, paddingVertical: 12, minHeight: 64 },
  filingText: { flex: 1, minWidth: 0, gap: 2 },
  filingId: { color: colors.textMuted },
  footnote: { paddingHorizontal: gutter, marginTop: spacing.sm, lineHeight: 18 },
  foot: { paddingHorizontal: gutter, paddingTop: spacing.xxl, gap: spacing.lg },
}));
