import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { memo, useCallback, useMemo } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { Disclaimer } from "../components/Disclaimer";
import { PhraseText } from "../components/Lead";
import { Rise, useEntrance } from "../components/Rise";
import { InsiderSkeleton } from "../components/Skeletons";
import { EmptyState, ErrorState } from "../components/StateViews";
import { Touchable } from "../components/Touchable";
import { RecordRows, RecordSummary } from "../components/TrackRecord";
import { TradeCard } from "../components/TradeCard";
import { RowDivider, SectionHeader, TickerAvatar, useBottomSpace } from "../components/ui";
import { useCompaniesKeyTrades, useCompanyLines, useInsiderTrades } from "../hooks/useInsider";
import { useBound } from "../hooks/useBound";
import { useNow } from "../hooks/useNow";
import { type CompanySummary, type FeedItem, INSIDER_TRADES_LIMIT } from "../lib/api";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { formatCompactCurrency, formatDay, prettifyName } from "../lib/format";
import { countWord, shortCompany } from "../lib/headline";
import { affiliations, affiliationText, insiderKey } from "../lib/insider";
import { buyEvents, firstResultDay, monthYear, recordLead, trackRecord, WINDOWS } from "../lib/trackRecord";
import { rowNote } from "../lib/tradeContext";
import type { AppStackParamList } from "../navigation/types";
import { colors, fonts, gutter, sectionGap, spacing, themed, lift, card } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "InsiderProfile">;

/** Companies named under the insider before "and N more". */
const AFFILIATIONS_SHOWN = 3;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="micro" numberOfLines={1}>{label}</AppText>
      <AppText style={styles.statValue} tabular numberOfLines={1} adjustsFontSizeToFit>{value}</AppText>
    </View>
  );
}

const tally = (rows: { total_value: number }[], days: number) =>
  days === 0 ? "None" : `${days} · ${formatCompactCurrency(rows.reduce((sum, t) => sum + t.total_value, 0))}`;

/**
 * One insider: who they are and where they file, a sentence on how their
 * buys turned out, the stock's move one, three and six months after each
 * open-market buy, and every filing of theirs the app holds, newest first.
 */
/** One filing in the insider's list, memoised with its tap bound here. */
const FilingRow = memo(function FilingRow({ item, now, note, onOpen }: { item: FeedItem; now: number; note: string | null | undefined; onOpen: ((item: FeedItem) => void) | null }) {
  const press = useBound(item, onOpen);
  return <TradeCard trade={item} company={item.company} now={now} ownPage note={note} onPress={press} />;
});

export function InsiderProfileScreen({ route, navigation }: Props) {
  const ref = useMemo(() => ({ cik: route.params.cik ?? null, name: route.params.name ?? "" }), [route.params.cik, route.params.name]);
  const now = useNow();
  const bottomSpace = useBottomSpace();
  const trades = useInsiderTrades(ref);
  const rows = useMemo(() => trades.data ?? [], [trades.data]);
  const enter = useEntrance(`insider-${insiderKey(ref)}`, !trades.isPending);

  const buys = useMemo(() => buyEvents(rows), [rows]);
  const buyCompanies = useMemo(() => [...new Set(buys.map((b) => b.company_id))], [buys]);
  const prices = useCompanyLines(buyCompanies);
  const record = useMemo(() => trackRecord(rows, prices.lines), [rows, prices.lines]);

  const companies = useMemo(() => {
    const out: Record<string, CompanySummary> = {};
    for (const t of rows) if (t.company) out[t.company.id] = t.company;
    return out;
  }, [rows]);
  const places = useMemo(() => affiliations(rows), [rows]);

  // Why each open-market trade matters: their own history, plus the other insiders at the same companies.
  const others = useCompaniesKeyTrades(useMemo(() => places.map((p) => p.company.id), [places]));
  const history = useMemo(() => [...new Map([...others, ...rows].map((t) => [t.id, t])).values()], [others, rows]);

  const openCompany = useCallback(
    (companyId: string) => navigation.navigate("CompanyDetail", { companyId, ticker: companies[companyId]?.ticker }),
    [navigation, companies],
  );
  const openTrade = useCallback((item: FeedItem) => openCompany(item.company_id), [openCompany]);

  if (waitingForConnection(trades)) {
    return (
      <View style={styles.stateScreen}>
        <ErrorState message={OFFLINE_MESSAGE} onRetry={() => trades.refetch()} />
      </View>
    );
  }
  if (trades.isPending) return <InsiderSkeleton />;
  if (trades.isLoadingError) {
    return (
      <View style={styles.stateScreen}>
        <ErrorState message={errorMessage(trades.error)} onRetry={() => trades.refetch()} />
      </View>
    );
  }

  const name = prettifyName(rows[0]?.reporting_owner_name ?? ref.name);
  if (rows.length === 0) {
    return (
      <View style={styles.stateScreen}>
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
  const phrase = recordLead({ record, sales: saleDays.length, firstSaleDay, filings: rows.length, pricesPending: prices.pending });
  const more = places.length - AFFILIATIONS_SHOWN;
  const nothingKnown = !prices.pending && WINDOWS.every((w) => record.summary[w].known === 0);
  const firstResult = nothingKnown ? firstResultDay(record, prices.lines) : null;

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

      <Rise enter={enter} index={1} style={styles.stats}>
        <Stat label="Open-market buys" value={tally(bought, buys.length)} />
        <Stat label="Open-market sales" value={tally(sold, saleDays.length)} />
        <Stat label="Routine filings" value={rows.length - open.length === 0 ? "None" : String(rows.length - open.length)} />
        <Stat label="On record since" value={monthYear(firstDay)} />
      </Rise>

      {buys.length ? (
        <Rise enter={enter} index={2} style={styles.section}>
          <SectionHeader title="Track record" right={<AppText variant="eyebrow">After each buy</AppText>} />
          {nothingKnown ? (
            // One buy last week: three columns of "not yet" would say less than a sentence does.
            <EmptyState
              compact
              label={firstResult ? "Too soon" : "No prices"}
              title="Nothing to measure yet"
              message={
                firstResult
                  ? `The first result needs prices up to ${formatDay(firstResult)}, a month after the ${buys.length === 1 ? "buy" : "earliest of these buys"}.`
                  : "The app holds no daily prices for these buys."
              }
            />
          ) : (
            <>
              <RecordSummary record={record} pending={prices.pending} />
              <RecordRows record={record} companies={companies} pending={prices.pending} onOpen={openCompany} />
              <AppText variant="micro" style={styles.footnote}>
                The stock's close on the day of each buy against its close one, three and six months later. "Not yet" means the time has not passed, or the app holds no prices that far.
              </AppText>
            </>
          )}
        </Rise>
      ) : null}

      <View style={styles.section}>
        <SectionHeader
          title="Every filing"
          right={<AppText variant="eyebrow">{rows.length >= INSIDER_TRADES_LIMIT ? `Newest ${rows.length}` : `${rows.length} on record`}</AppText>}
        />
      </View>
    </View>
  );

  return (
    <FlatList<FeedItem>
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: bottomSpace }}
      data={rows}
      keyExtractor={(t) => t.id}
      ListHeaderComponent={header}
      ItemSeparatorComponent={RowDivider}
      renderItem={({ item }) => <FilingRow item={item} now={now} note={rowNote(item, history)} onOpen={item.company ? openTrade : null} />}
      maxToRenderPerBatch={8}
      windowSize={9}
      removeClippedSubviews
      ListFooterComponent={
        <View style={styles.foot}>
          <AppText variant="micro">
            From the Form 4 filings the app has collected at S&P 1500 and Nasdaq-100 companies. Earlier trades, and trades at other companies, are not here.
          </AppText>
          <Disclaimer />
        </View>
      }
      refreshControl={
        <RefreshControl
          refreshing={trades.isRefetching}
          onRefresh={() => {
            trades.refetch();
            prices.refetch();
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
  placeText: { flexShrink: 1, fontSize: 15, lineHeight: 21 },
  morePlaces: { marginTop: 2 },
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
  footnote: { paddingHorizontal: gutter, marginTop: spacing.md },
  foot: { paddingHorizontal: gutter, paddingTop: spacing.xxl, gap: spacing.lg },
}));
