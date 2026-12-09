import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { memo, useCallback, useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { ActivityCalendarView, CALENDAR_MIN_WEEKS, CALENDAR_NOTE, tradedWeeks } from "../components/ActivityCalendar";
import { AppText } from "../components/AppText";
import { useHeaderSpace } from "../components/Frosted";
import { Disclaimer } from "../components/Disclaimer";
import { InfoButton } from "../components/InfoButton";
import { PhraseText } from "../components/Lead";
import { Rise, useEntrance } from "../components/Rise";
import { SeeAll, firstRows } from "../components/SeeAll";
import { InsiderSkeleton } from "../components/Skeletons";
import { EmptyState, ErrorState } from "../components/StateViews";
import { Touchable } from "../components/Touchable";
import { RecordRows, RecordVerdict } from "../components/TrackRecord";
import { TradeCard } from "../components/TradeCard";
import { RowDivider, TickerAvatar, useBottomSpace } from "../components/ui";
import { DetailHeader, sectionGap } from "../components/DetailSection";
import { StatFigure, StatFigures } from "../components/viz";
import { useCompaniesKeyTrades, useInsiderResults, useInsiderTrades } from "../hooks/useInsider";
import { useBound } from "../hooks/useBound";
import { useNow } from "../hooks/useNow";
import { type CompanySummary, type FeedItem, INSIDER_TRADES_LIMIT } from "../lib/api";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { dayOf, monthShort, shortDay } from "../lib/dates";
import { formatSignedCurrency, prettifyName } from "../lib/format";
import { countWord, shortCompany } from "../lib/headline";
import { activityCalendar } from "../lib/activityCalendar";
import { affiliations, affiliationText, insiderKey } from "../lib/insider";
import { boughtSentence } from "../lib/insiderResults";
import { recordLead, trackRecord } from "../lib/trackRecord";
import { rowNote } from "../lib/tradeContext";
import type { AppStackParamList } from "../navigation/types";
import { colors, gutter, spacing, themed } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "InsiderProfile">;

/** Companies named under the insider before "and N more". */
const AFFILIATIONS_SHOWN = 3;

const sum = (rows: { total_value: number }[]) => rows.reduce((total, t) => total + t.total_value, 0);

/**
 * How many of an insider's filings are routine, said once above the list
 * they sit in (each such row also says why). Null when none is, and when
 * every one is: the sentence at the top of the page already says that.
 */
export function routineNote(routine: number, filings: number): string | null {
  if (routine <= 0 || routine >= filings) return null;
  return routine === 1
    ? "One of these is routine: an award, an exercise, a gift, or a sale for tax or under a plan."
    : `${countWord(routine)} of these are routine: awards, exercises, gifts, or sales for tax or under a plan.`;
}

/**
 * One insider: who they are and where they file, how often they bought, how
 * each open-market buy has done so far against the S&P 500 (and after 30,
 * 90 and 365 days), and every filing of theirs the app holds, newest first.
 */
/** One filing in the insider's list, memoised with its tap bound here. */
const FilingRow = memo(function FilingRow({ item, now, note, onOpen }: { item: FeedItem; now: number; note: string | null | undefined; onOpen: ((item: FeedItem) => void) | null }) {
  const press = useBound(item, onOpen);
  return <TradeCard trade={item} company={item.company} now={now} ownPage note={note} onPress={press} />;
});

export function InsiderProfileScreen({ route, navigation }: Props) {
  // On an iPhone the header is frosted and the page starts under it: what does not scroll starts below it.
  const headerSpace = useHeaderSpace();
  const ref = useMemo(() => ({ cik: route.params.cik ?? null, name: route.params.name ?? "" }), [route.params.cik, route.params.name]);
  const now = useNow();
  const bottomSpace = useBottomSpace();
  const trades = useInsiderTrades(ref);
  const rows = useMemo(() => trades.data ?? [], [trades.data]);
  const enter = useEntrance(`insider-${insiderKey(ref)}`, !trades.isPending);

  // Results so far against the S&P 500: prices only for the companies they bought, only while this page is open.
  const results = useInsiderResults(rows);
  const buys = results.results?.rows ?? [];

  const companies = useMemo(() => {
    const out: Record<string, CompanySummary> = {};
    for (const t of rows) if (t.company) out[t.company.id] = t.company;
    return out;
  }, [rows]);
  const places = useMemo(() => affiliations(rows), [rows]);
  // The past year as a calendar of weeks: worked out once per list and calendar day.
  const today = dayOf(now);
  const calendar = useMemo(() => activityCalendar(rows, today), [rows, today]);

  // Why each open-market trade matters: their own history, plus the other insiders at the same companies.
  const others = useCompaniesKeyTrades(useMemo(() => places.map((p) => p.company.id), [places]));
  const history = useMemo(() => [...new Map([...others, ...rows].map((t) => [t.id, t])).values()], [others, rows]);

  const openCompany = useCallback(
    (companyId: string) => navigation.navigate("CompanyDetail", { companyId, ticker: companies[companyId]?.ticker }),
    [navigation, companies],
  );
  const openTrade = useCallback((item: FeedItem) => openCompany(item.company_id), [openCompany]);
  // Every filing: eight, then "See all".
  const [allFilings, setAllFilings] = useState(false);
  const filingList = firstRows(rows, allFilings);

  if (waitingForConnection(trades)) {
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        <ErrorState message={OFFLINE_MESSAGE} onRetry={() => trades.refetch()} />
      </View>
    );
  }
  if (trades.isPending) return <InsiderSkeleton />;
  if (trades.isLoadingError) {
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        <ErrorState message={errorMessage(trades.error)} onRetry={() => trades.refetch()} />
      </View>
    );
  }

  const name = prettifyName(rows[0]?.reporting_owner_name ?? ref.name);
  if (rows.length === 0) {
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        <EmptyState
          title={ref.name ? `No trades on record for ${prettifyName(ref.name)}` : "No trades on record for this insider"}
          message="The app keeps filings at S&P 1500 and Nasdaq-100 companies."
        />
      </View>
    );
  }

  const open = rows.filter((t) => t.signal_direction !== 0 && t.total_value > 0);
  const bought = open.filter((t) => t.signal_direction > 0);
  const sold = open.filter((t) => t.signal_direction < 0);
  const saleDays = [...new Set(sold.map((t) => `${t.company_id}|${t.transaction_date}`))];
  const firstSaleDay = sold.map((t) => t.transaction_date).sort()[0] ?? null;
  const firstDay = rows.map((t) => t.transaction_date).sort()[0];
  // A spree of buys a few days apart counts once, here and in the track record.
  const phrase = buys.length
    ? [{ text: boughtSentence(buys) }]
    : recordLead({ record: trackRecord([], {}), sales: saleDays.length, firstSaleDay, filings: rows.length });
  const more = places.length - AFFILIATIONS_SHOWN;
  // Said once: what the sentence says (how many buys, or sales, and since when) the grid leaves out.
  const told = buys.length ? "buys" : saleDays.length ? "sales" : "none";
  const toldSince = told === "buys" ? buys.map((b) => b.day).sort()[0] : told === "sales" ? firstSaleDay : null;
  const sinceSaid = !!toldSince && toldSince.slice(0, 7) === firstDay.slice(0, 7);
  // With buys in the sentence, the figure says how many sales the total covers; alone, the sentence has already counted them.
  const soldLabel = told === "buys" && saleDays.length > 1 ? `Sold in ${countWord(saleDays.length, true)} open-market sales` : "Sold on the open market";
  const routine = routineNote(rows.length - open.length, rows.length);

  const header = (
    <View>
      <Rise enter={enter} index={0} style={styles.hero}>
        <AppText variant="headline" accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.name} testID="insider-name">
          {name}
        </AppText>
        <View style={styles.places}>
          {places.slice(0, AFFILIATIONS_SHOWN).map((p) => {
            const text = affiliationText(p.role, shortCompany(p.company.company_name, p.company.ticker));
            return (
              <Touchable
                key={p.company.id}
                onPress={() => openCompany(p.company.id)}
                haptic="tick"
                scale={0.98}
                style={styles.place}
                accessibilityRole="button"
                accessibilityLabel={text}
                accessibilityHint={`Opens ${p.company.ticker}`}
                testID={`insider-company-${p.company.ticker}`}
              >
                <TickerAvatar ticker={p.company.ticker} logoUrl={p.company.logo_url} size={28} />
                <AppText variant="body" color={colors.textSecondary} numberOfLines={1} style={styles.placeText}>{text}</AppText>
                <Ionicons name="chevron-forward" size={15} color={colors.textFaint} />
              </Touchable>
            );
          })}
          {more > 0 ? (
            <AppText variant="caption" style={styles.morePlaces}>{`and ${countWord(more, true)} more ${more === 1 ? "company" : "companies"}`}</AppText>
          ) : null}
        </View>
        <PhraseText phrase={phrase} variant="story" style={styles.story} />
      </Rise>

      {/* The money, as the page's headline figures: what the sentence does not say (it has how often, and since when). */}
      <Rise enter={enter} index={1}>
        <StatFigures style={styles.figures}>
          {told === "buys" ? <StatFigure value={formatSignedCurrency(sum(bought), 1)} label="Bought on the open market" tone="buy" /> : null}
          {told === "buys" && saleDays.length === 0 ? <StatFigure value="None" label="Sold on the open market" tone="muted" /> : null}
          {sold.length ? <StatFigure value={formatSignedCurrency(sum(sold), -1)} label={soldLabel} tone="sell" /> : null}
          {sinceSaid ? null : <StatFigure value={`${monthShort(firstDay)} ${firstDay.slice(0, 4)}`} label="On record since" />}
        </StatFigures>
      </Rise>

      {/* The year as a grid of weeks, once there is a pattern to see: one or two trades are said in the sentence above. */}
      {tradedWeeks(calendar) >= CALENDAR_MIN_WEEKS ? (
        <Rise enter={enter} index={2} style={styles.section}>
          <DetailHeader title="Past year" right={<InfoButton title="Past year" lines={[CALENDAR_NOTE]} />} />
          <ActivityCalendarView calendar={calendar} />
        </Rise>
      ) : null}

      {results.results && buys.length ? (
        <Rise enter={enter} index={3} style={styles.section}>
          <DetailHeader title="Track record" right={<AppText variant="tag">Against the S&P 500</AppText>} />
          <RecordVerdict results={results.results} pending={results.pending} />
          <RecordRows results={results.results} companies={companies} pending={results.pending} today={today} onOpen={openCompany} />
          <AppText variant="micro" style={styles.footnote}>
            {`Past results, so far. Each buy is measured from the price paid (or that day's close, when the filed price is far from it) to the first close 30, 90 and 365 days later, and set against the S&P 500 (SPY) over the same days. Buys in one company a few days apart count once. ${results.results.latestDay ? `Prices to ${shortDay(results.results.latestDay, today)}.` : ""}`}
          </AppText>
        </Rise>
      ) : null}

      <View style={styles.section}>
        <DetailHeader
          title="Every filing"
          right={<AppText variant="tag">{rows.length >= INSIDER_TRADES_LIMIT ? `Newest ${rows.length}` : `${rows.length} on record`}</AppText>}
        />
        {/* How many of the list are routine, where the list is: each such row says why. */}
        {routine ? <AppText variant="caption" style={styles.listNote} testID="insider-routine">{routine}</AppText> : null}
      </View>
    </View>
  );

  return (
    <FlatList<FeedItem>
      contentInsetAdjustmentBehavior="automatic"
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: bottomSpace }}
      data={filingList.rows as FeedItem[]}
      keyExtractor={(t) => t.id}
      ListHeaderComponent={header}
      ItemSeparatorComponent={RowDivider}
      renderItem={({ item }) => <FilingRow item={item} now={now} note={rowNote(item, history)} onOpen={item.company ? openTrade : null} />}
      maxToRenderPerBatch={8}
      windowSize={9}
      removeClippedSubviews
      ListFooterComponent={
        <View>
          {filingList.more ? <SeeAll count={rows.length} label="filings" onPress={() => setAllFilings(true)} testID="insider-see-all" /> : null}
          <View style={styles.foot}>
          <AppText variant="micro">
            From the Form 4 filings the app has collected at S&P 1500 and Nasdaq-100 companies. Earlier trades, and trades at other companies, are not here.
          </AppText>
          <Disclaimer />
          </View>
        </View>
      }
      refreshControl={
        <RefreshControl
          refreshing={trades.isRefetching}
          onRefresh={() => {
            trades.refetch();
            results.refetch();
          }}
          tintColor={colors.textMuted}
        />
      }
      initialNumToRender={12}
    />
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { backgroundColor: colors.background },
  stateScreen: { flex: 1, backgroundColor: colors.background },
  hero: { paddingHorizontal: gutter, paddingTop: spacing.sm },
  name: { marginTop: 2 },
  places: { marginTop: spacing.sm },
  place: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  placeText: { flexShrink: 1 },
  morePlaces: { marginTop: 2 },
  story: { marginTop: 14 },
  // The headline figures, on the page with no box, under the sentence they add to.
  figures: { marginHorizontal: gutter, marginTop: sectionGap - spacing.sm },
  listNote: { paddingHorizontal: gutter, marginBottom: spacing.sm },
  section: { paddingTop: sectionGap },
  footnote: { paddingHorizontal: gutter, marginTop: spacing.md },
  foot: { paddingHorizontal: gutter, paddingTop: spacing.xxl, gap: spacing.lg },
}));
