import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { memo, useCallback, useMemo, useState } from "react";
import { FlatList, Linking, RefreshControl, StyleSheet, View } from "react-native";
import { MemberPhoto } from "../components/MemberPhoto";
import { AppText } from "../components/AppText";
import { CongressRow } from "../components/CongressRow";
import { Disclaimer } from "../components/Disclaimer";
import { PhraseText } from "../components/Lead";
import { Rise, useEntrance } from "../components/Rise";
import { InsiderSkeleton } from "../components/Skeletons";
import { EmptyState, ErrorState } from "../components/StateViews";
import { StockRow } from "../components/StockRow";
import { RowPressable, Touchable } from "../components/Touchable";
import { RowDivider, SectionHeader, useBottomSpace } from "../components/ui";
import { useCongressMember } from "../hooks/useCongress";
import { useBound } from "../hooks/useBound";
import { useNow } from "../hooks/useNow";
import {
  buySellCount,
  type CongressFiling,
  type CongressTrade,
  filingLine,
  memberLead,
  memberLine,
  memberSummary,
  REPORTING_LIMIT_DAYS,
  totalRange,
} from "../lib/congress";
import { MEMBER_TRADES_LIMIT } from "../lib/congressApi";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { formatDay, formatShortDay } from "../lib/format";
import type { AppStackParamList } from "../navigation/types";
import { card, colors, fonts, gutter, lift, sectionGap, spacing, themed } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "CongressMember">;

/** Companies and filings shown before "Show all". */
const COMPANIES_SHOWN = 5;
const FILINGS_SHOWN = 4;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="micro" numberOfLines={1}>{label}</AppText>
      <AppText style={styles.statValue} tabular numberOfLines={1} adjustsFontSizeToFit>{value}</AppText>
    </View>
  );
}

/** One report: the day it was filed and what it holds; opens the original PDF. */
function FilingRow({ filing }: { filing: CongressFiling }) {
  const read = filing.status === "parsed";
  return (
    <RowPressable
      onPress={() => Linking.openURL(filing.source_url)}
      style={styles.filing}
      accessibilityRole="link"
      accessibilityLabel={`Report filed ${formatDay(filing.filed_date)}, ${filingLine(filing)}`}
      accessibilityHint="Opens the original filing"
      testID={`congress-filing-${filing.doc_id}`}
    >
      <View style={styles.filingText}>
        <AppText variant="bodyStrong" numberOfLines={1}>{`Filed ${formatDay(filing.filed_date)}`}</AppText>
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
  const { memberId } = route.params;
  const now = useNow();
  const bottomSpace = useBottomSpace();
  const { member, trades, filings, notSwitchedOn } = useCongressMember(memberId);
  const rows = useMemo(() => trades.data ?? [], [trades.data]);
  const summary = useMemo(() => memberSummary(rows), [rows]);
  const enter = useEntrance(`congress-member-${memberId}`, !member.isPending && !trades.isPending);
  const [allCompanies, setAllCompanies] = useState(false);
  const [allFilings, setAllFilings] = useState(false);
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
      <View style={styles.stateScreen}>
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
      <View style={styles.stateScreen}>
        <ErrorState message={OFFLINE_MESSAGE} onRetry={retry} />
      </View>
    );
  }
  if (member.isPending || trades.isPending) return <InsiderSkeleton />;
  if (member.isLoadingError || trades.isLoadingError) {
    const error = member.error ?? trades.error;
    const missing = (error as { status?: number } | null)?.status === 404;
    return (
      <View style={styles.stateScreen}>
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

  const header = (
    <View>
      <Rise enter={enter} index={0} style={styles.hero}>
        <MemberPhoto member={person} size={84} />
        <AppText variant="headline" accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.name} testID="congress-member-name">
          {person.full_name}
        </AppText>
        <AppText variant="body" color={colors.textSecondary} style={styles.seat}>{memberLine(person)}</AppText>
        <PhraseText phrase={memberLead(summary)} variant="story" style={styles.story} />
      </Rise>

      <Rise enter={enter} index={1} style={styles.stats}>
        <Stat label={`Stock buys (${summary.buys.length})`} value={summary.buys.length ? totalRange(summary.buys) : "None"} />
        <Stat label={`Stock sales (${summary.sells.length})`} value={summary.sells.length ? totalRange(summary.sells) : "None"} />
        <Stat label="Typical filing delay" value={summary.typicalDelay === null ? "Not known" : `${summary.typicalDelay} day${summary.typicalDelay === 1 ? "" : "s"}`} />
        <Stat label={`Reported after ${REPORTING_LIMIT_DAYS} days`} value={summary.measured === 0 ? "Not known" : summary.late === 0 ? "None" : `${summary.late} of ${summary.measured}`} />
        <Stat label="Other assets" value={summary.other ? String(summary.other) : "None"} />
        <Stat label="Latest report" value={person.last_filed ? formatShortDay(person.last_filed, now) : summary.lastFiled ? formatShortDay(summary.lastFiled, now) : "None"} />
      </Rise>

      {summary.companies.length ? (
        <Rise enter={enter} index={2} style={styles.section}>
          <SectionHeader title="Most traded" right={<AppText variant="eyebrow">{`${summary.companies.length} ${summary.companies.length === 1 ? "company" : "companies"}`}</AppText>} />
          {companies.map((c, i) => (
            <View key={c.key}>
              {i > 0 ? <RowDivider /> : null}
              <StockRow
                ticker={c.ticker ?? c.label}
                name={c.company?.company_name ?? c.label}
                logoUrl={c.company?.logo_url}
                meta={`${buySellCount(c.buys, c.sells)} · last ${formatShortDay(c.latest, now)}`}
                right={<AppText variant="figure" tabular color={colors.textSecondary} numberOfLines={1}>{totalRange(c.rows)}</AppText>}
                onPress={c.company ? () => openCompany(c) : undefined}
                accessibilityLabel={`${c.label}: ${buySellCount(c.buys, c.sells)}, ${totalRange(c.rows)} in all`}
                testID={`congress-company-${c.ticker ?? c.key}`}
              />
            </View>
          ))}
          {summary.companies.length > COMPANIES_SHOWN && !allCompanies ? (
            <ShowAll label={`Show all ${summary.companies.length} companies`} onPress={() => setAllCompanies(true)} />
          ) : null}
        </Rise>
      ) : null}

      <View style={styles.section}>
        <SectionHeader
          title="Original filings"
          right={<AppText variant="eyebrow">{reports.length ? `${reports.length} report${reports.length === 1 ? "" : "s"}` : ""}</AppText>}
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
            {reports.length > FILINGS_SHOWN && !allFilings ? <ShowAll label={`Show all ${reports.length} reports`} onPress={() => setAllFilings(true)} /> : null}
            {unread > 0 ? (
              <AppText variant="micro" style={styles.footnote}>
                {`${unread} of these ${unread === 1 ? "was" : "were"} filed on paper. A scanned page cannot be read by machine, so ${unread === 1 ? "its trades are" : "their trades are"} not in the lists here: open the original to see them.`}
              </AppText>
            ) : null}
          </>
        )}
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="Every trade"
          right={<AppText variant="eyebrow">{rows.length >= MEMBER_TRADES_LIMIT ? `Newest ${rows.length}` : `${rows.length} on record`}</AppText>}
        />
        {rows.length === 0 ? (
          <AppText variant="caption" style={styles.padded}>
            {unread > 0 ? "Nothing readable yet: this member's reports were filed on paper." : "No trades on record."}
          </AppText>
        ) : null}
      </View>
    </View>
  );

  return (
    <FlatList<CongressTrade>
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: bottomSpace }}
      data={rows}
      keyExtractor={(t) => t.id}
      ListHeaderComponent={header}
      ItemSeparatorComponent={RowDivider}
      renderItem={({ item }) => <MemberTradeRow trade={item} now={now} onOpen={item.company ? openCompany : null} />}
      maxToRenderPerBatch={8}
      windowSize={9}
      removeClippedSubviews
      ListFooterComponent={
        <View style={styles.foot}>
          <AppText variant="micro">
            From the Periodic Transaction Reports this member filed with the Clerk of the House. Amounts are the ranges the law asks for; totals add the low ends and the high ends and are ranges too. A report can cover a spouse's or a dependent child's account.
          </AppText>
          <Disclaimer />
        </View>
      }
      refreshControl={<RefreshControl refreshing={trades.isRefetching} onRefresh={retry} tintColor={colors.textMuted} />}
      initialNumToRender={12}
    />
  );
}

function ShowAll({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Touchable onPress={onPress} haptic="tick" scale={0.98} style={styles.showAll} accessibilityRole="button" accessibilityLabel={label}>
      <AppText style={styles.showAllText}>{label}</AppText>
      <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
    </Touchable>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { backgroundColor: colors.background },
  stateScreen: { flex: 1, backgroundColor: colors.background },
  hero: { paddingHorizontal: gutter, paddingTop: spacing.sm },
  name: { marginTop: spacing.lg },
  seat: { marginTop: spacing.sm, fontSize: 15, lineHeight: 21 },
  story: { marginTop: 14 },
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 16,
    marginHorizontal: gutter,
    marginTop: 26,
    ...lift("card"),
    borderRadius: card.radius,
    paddingVertical: 18,
    paddingLeft: 18,
    paddingRight: 6,
  },
  stat: { width: "50%", gap: 3, paddingRight: spacing.md },
  statValue: { ...fonts.monoMedium, fontSize: 15, lineHeight: 20, color: colors.text },
  section: { paddingTop: sectionGap },
  padded: { paddingHorizontal: gutter },
  filing: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: gutter, paddingVertical: 12, minHeight: 64 },
  filingText: { flex: 1, minWidth: 0, gap: 2 },
  filingId: { color: colors.textMuted },
  showAll: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter, minHeight: 44, paddingRight: spacing.md },
  showAllText: { ...fonts.medium, fontSize: 14, color: colors.textSecondary },
  footnote: { paddingHorizontal: gutter, marginTop: spacing.sm, lineHeight: 18 },
  foot: { paddingHorizontal: gutter, paddingTop: spacing.xxl, gap: spacing.lg },
}));
