/**
 * Ticker search modal. Searches tracked companies; tickers that are not
 * tracked yet can be imported from SEC EDGAR through the Edge Function.
 */

import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Platform, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MemberPhoto } from "./MemberPhoto";
import { useCongressSearch } from "../hooks/useCongress";
import { useFundSearch } from "../hooks/useFunds";
import { useInsiderSearch } from "../hooks/useInsider";
import { useStakeSearch } from "../hooks/useStakes";
import { filerName, scheduleTag, type Stake, stakeHeadline } from "../lib/stakes";
import { useRecentSearches } from "../hooks/useDiscover";
import { useAddToWatchlist, useWatchlist } from "../hooks/useWatchlist";
import { type CompanySummary, fetchLeaderboard, queryKeys, sanitizeSearchTerm, searchCompanies, trackTicker } from "../lib/api";
import { type CongressMember, memberLine } from "../lib/congress";
import type { Fund } from "../lib/funds";
import { pickSuggestions } from "../lib/discover";
import { formatCompactCurrency, formatSignedCurrency } from "../lib/format";
import { dayWord } from "../lib/dates";
import { affiliationText, type InsiderRef } from "../lib/insider";
import type { InsiderHit } from "../lib/insiderSearch";
import { errorMessage } from "../lib/errors";
import { card, avatarGap, avatarSize, colors, fonts, gutter, radius, spacing, themed, typeScale } from "../theme";
import { AppText, MetaLine } from "./AppText";
import { Button } from "./Button";
import { FundLogo } from "./FundLogo";
import { Sheet } from "./Sheet";
import { EmptyState } from "./StateViews";
import { RowPressable, RowPressable as Row, Touchable } from "./Touchable";
import { Divider, IconButton, SkeletonRows, TickerAvatar } from "./ui";

const TICKER_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/;

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

type SearchProps = Parameters<typeof SearchSheet>[0];

/**
 * Company search. By default a result is added to the watchlist; with
 * `onOpen`, tapping a result opens the company instead (header search).
 *
 * Every tab's header carries one, closed: nothing of it (a dozen queries and
 * a sheet) is built until it is first opened, and then it stays, so it can
 * slide away and open again at once.
 */
export function TickerSearchModal(props: SearchProps) {
  const opened = useRef(false);
  if (props.visible) opened.current = true;
  return opened.current ? <SearchSheet {...props} /> : null;
}

function SearchSheet({
  visible,
  onClose,
  onOpen,
  onOpenMember,
  onOpenFund,
  onOpenInsider,
  onOpenStake,
}: {
  visible: boolean;
  onClose: () => void;
  onOpen?: (company: CompanySummary) => void;
  /** With this, typing a name also lists matching members of Congress under the companies. */
  onOpenMember?: (member: CongressMember) => void;
  /** With this, typing a name also lists matching funds the app follows under the companies. */
  onOpenFund?: (fund: Fund) => void;
  /** With this, typing a person's name also lists the insiders who file under it. */
  onOpenInsider?: (ref: InsiderRef) => void;
  /** With this, typing a filer's name also lists their 5% stakes (Schedule 13D / 13G). */
  onOpenStake?: (stake: Stake) => void;
}) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const term = useDebounced(sanitizeSearchTerm(text), 250);
  const { data: watchlist } = useWatchlist();
  const add = useAddToWatchlist();

  const results = useQuery({
    queryKey: queryKeys.search(term.toUpperCase()),
    queryFn: () => searchCompanies(term),
    enabled: visible && term.length > 0,
    meta: { persist: false },
    staleTime: 30_000,
  });

  // Members of Congress whose name matches (header search only). Empty, not an error, when the backend has none.
  const memberResults = useCongressSearch(term, visible && !!onOpenMember);
  const members = onOpenMember ? memberResults.data ?? [] : [];
  // Funds whose name or manager matches (header search only). Empty, not an error, when the backend has none.
  const fundResults = useFundSearch(term, visible && !!onOpenFund);
  const funds = onOpenFund ? fundResults.data ?? [] : [];
  // Insiders by name, in either order and in part (header search only).
  const insiderResults = useInsiderSearch(term, visible && !!onOpenInsider);
  const insiders = onOpenInsider ? insiderResults.data ?? [] : [];
  // 5% stakes by the filer's name (header search only). Empty, not an error, while the backend has none.
  const stakeResults = useStakeSearch(term, visible && !!onOpenStake);
  const stakes = onOpenStake ? stakeResults.data ?? [] : [];

  // Before anything is typed: what was looked up lately, and the companies insiders are buying.
  const { recents, remember, clear } = useRecentSearches(visible);
  const leaders = useQuery({
    queryKey: queryKeys.leaderboard("buying"),
    queryFn: () => fetchLeaderboard("buying"),
    enabled: visible && term.length === 0,
  });
  const suggestions = pickSuggestions(leaders.data ?? [], recents.map((r) => r.id), 4);

  useEffect(() => {
    if (!visible) {
      setText("");
      setMessage(null);
    }
  }, [visible]);

  const watchedIds = new Set(watchlist?.map((w) => w.company?.id).filter(Boolean));
  const candidate = term.toUpperCase();
  const exactMatch = results.data?.some((c) => c.ticker === candidate.replace(/\./g, "-"));
  const canImport = TICKER_PATTERN.test(candidate) && !results.isFetching && !exactMatch && term.length > 0;

  /** A result, a recent search or a suggestion was chosen: open it or add it, and remember it. */
  // Result rows are handed one function for the life of the sheet; it reads the latest state when called.
  const chooseLatest = useRef<(company: CompanySummary) => void>(() => {});
  const chooseRow = useCallback((company: CompanySummary) => chooseLatest.current(company), []);
  chooseLatest.current = choose;

  function choose(company: CompanySummary) {
    remember(company);
    if (onOpen) onOpen(company);
    else if (!watchedIds.has(company.id)) addCompany(company);
  }

  async function addCompany(company: CompanySummary) {
    setMessage(null);
    try {
      await add.mutateAsync(company.id);
      setMessage({ tone: "success", text: `${company.ticker} added to your watchlist.` });
    } catch (error) {
      setMessage({ tone: "error", text: errorMessage(error) });
    }
  }

  async function importTicker() {
    setImporting(true);
    setMessage(null);
    try {
      const result = await trackTicker(candidate);
      if (onOpen) {
        queryClient.invalidateQueries({ queryKey: ["search"] });
        remember({ id: result.companyId, ticker: result.ticker, company_name: result.ticker });
        onOpen({ id: result.companyId, ticker: result.ticker, company_name: result.ticker, cik: "" });
        return;
      }
      await add.mutateAsync(result.companyId);
      queryClient.invalidateQueries({ queryKey: ["search"] });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      setMessage({
        tone: "success",
        text: `${result.ticker} is now tracked (${result.imported} recent filings imported) and on your watchlist.`,
      });
    } catch (error) {
      setMessage({ tone: "error", text: errorMessage(error) });
    } finally {
      setImporting(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      header={
        <View style={[styles.header, Platform.OS === "ios" && styles.headerNative]}>
          <AppText variant="title">{onOpen ? "Search" : "Add a stock"}</AppText>
          <IconButton icon="close" label="Close" onPress={onClose} size={26} />
        </View>
      }
    >
      <View style={[styles.container, { paddingBottom: insets.bottom + spacing.lg }]}>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder={onOpenInsider ? "Ticker, company or person" : "Ticker or company name"}
            placeholderTextColor={colors.placeholder}
            style={styles.input}
            returnKeyType="search"
            maxFontSizeMultiplier={1.3}
            accessibilityLabel={onOpenInsider ? "Search by ticker, company, insider, fund or member of Congress" : "Search by ticker or company name"}
          />
          {results.isFetching || insiderResults.isFetching ? <ActivityIndicator color={colors.textMuted} /> : null}
        </View>

        {message ? (
          <AppText variant="caption" color={message.tone === "error" ? colors.sell : colors.buy} style={styles.message}>
            {message.text}
          </AppText>
        ) : null}

        <FlatList
          data={results.data ?? []}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={Separator}
          renderItem={({ item }) => (
            <ResultRow item={item} opens={!!onOpen} watched={watchedIds.has(item.id)} busy={add.isPending} onChoose={chooseRow} />
          )}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          ListEmptyComponent={
            term.length === 0 ? (
              recents.length || suggestions.length || leaders.isPending ? (
                <View testID="search-discover">
                  {recents.length ? (
                    <View>
                      <View style={styles.sectionHead}>
                        <AppText variant="tag" color={colors.accent} accessibilityRole="header">Recent</AppText>
                        <Touchable onPress={clear} hitSlop={14} haptic="tick" accessibilityRole="button" accessibilityLabel="Clear recent searches" testID="search-clear-recent">
                          <AppText variant="tag">Clear</AppText>
                        </Touchable>
                      </View>
                      {recents.map((c, i) => (
                        <View key={c.id}>
                          {i > 0 ? <Separator /> : null}
                          <Row
                            bleed={gutter}
                            style={styles.row}
                            disabled={!onOpen && (watchedIds.has(c.id) || add.isPending)}
                            onPress={() => choose({ ...c, cik: "" })}
                            accessibilityRole="button"
                            accessibilityLabel={`${onOpen ? "Open" : watchedIds.has(c.id) ? "Already watching" : "Add"} ${c.ticker}, ${c.company_name}`}
                            testID={`search-recent-${c.ticker}`}
                          >
                            <TickerAvatar ticker={c.ticker} logoUrl={c.logo_url} />
                            <View style={styles.rowText}>
                              <AppText variant="bodyStrong">{c.ticker}</AppText>
                              <AppText variant="caption" numberOfLines={1}>{c.company_name}</AppText>
                            </View>
                            {onOpen ? (
                              <Ionicons name="time-outline" size={18} color={colors.textFaint} />
                            ) : (
                              <Ionicons name={watchedIds.has(c.id) ? "checkmark-circle" : "add-circle"} size={28} color={watchedIds.has(c.id) ? colors.textMuted : colors.primary} />
                            )}
                          </Row>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  <View style={[styles.sectionHead, recents.length ? styles.sectionGap : null]}>
                    <AppText variant="tag" color={colors.accent} accessibilityRole="header">Insiders are buying</AppText>
                    <AppText variant="tag">Last 90 days</AppText>
                  </View>
                  {leaders.isPending ? (
                    <View style={styles.bleed}><SkeletonRows rows={3} /></View>
                  ) : (
                    suggestions.map((row, i) => (
                      <View key={row.company_id}>
                        {i > 0 ? <Separator /> : null}
                        <Row
                          bleed={gutter}
                          style={styles.row}
                          disabled={!onOpen && (watchedIds.has(row.company_id) || add.isPending)}
                          onPress={() => choose({ id: row.company_id, ticker: row.ticker, company_name: row.company_name, cik: "", logo_url: row.logo_url })}
                          accessibilityRole="button"
                          accessibilityLabel={`${onOpen ? "Open" : watchedIds.has(row.company_id) ? "Already watching" : "Add"} ${row.ticker}, ${row.company_name}. Insiders bought ${formatCompactCurrency(row.buy_value)}.`}
                          testID={`search-suggest-${row.ticker}`}
                        >
                          <TickerAvatar ticker={row.ticker} logoUrl={row.logo_url} />
                          <View style={styles.rowText}>
                            <AppText variant="bodyStrong">{row.ticker}</AppText>
                            <AppText variant="caption" numberOfLines={1}>{row.company_name}</AppText>
                          </View>
                          <AppText variant="figure" tabular color={colors.buy}>{`+${formatCompactCurrency(row.buy_value)}`}</AppText>
                          {onOpen ? null : (
                            <Ionicons name={watchedIds.has(row.company_id) ? "checkmark-circle" : "add-circle"} size={28} color={watchedIds.has(row.company_id) ? colors.textMuted : colors.primary} />
                          )}
                        </Row>
                      </View>
                    ))
                  )}
                  <AppText variant="micro" style={styles.note}>
                    Type a ticker or part of a name. Any US ticker that is not tracked yet can be imported from the SEC.
                  </AppText>
                </View>
              ) : (
              <EmptyState
                compact
                flush
                label={onOpen ? "Search" : "Add a stock"}
                title="Find a company"
                message="Type a ticker or part of a name. Any US ticker that is not tracked yet can be imported from the SEC."
              />
              )
            ) : !results.isFetching && !insiderResults.isFetching && !canImport && members.length === 0 && funds.length === 0 && insiders.length === 0 && stakes.length === 0 ? (
              <EmptyState
                compact
                flush
                label="No match"
                title={`Nothing matches \u201C${term}\u201D`}
                message={onOpenInsider ? "Try the ticker, or fewer letters of the name." : "Try the ticker, or fewer letters of the company's name."}
              />
            ) : undefined
          }
          ListFooterComponent={
            <>
              {insiders.length && onOpenInsider ? (
                <View testID="search-insiders">
                  <View style={[styles.sectionHead, results.data?.length ? styles.sectionGap : null]}>
                    <AppText variant="tag" color={colors.accent} accessibilityRole="header">Insiders</AppText>
                    <AppText variant="tag">Latest trade</AppText>
                  </View>
                  {insiders.map((hit, i) => (
                    <View key={hit.key}>
                      {i > 0 ? <Separator /> : null}
                      <InsiderResultRow hit={hit} onOpen={onOpenInsider} />
                    </View>
                  ))}
                </View>
              ) : null}
              {stakes.length && onOpenStake ? (
                <View testID="search-stakes">
                  <View style={[styles.sectionHead, results.data?.length || insiders.length ? styles.sectionGap : null]}>
                    <AppText variant="tag" color={colors.accent} accessibilityRole="header">5% stakes</AppText>
                    <AppText variant="tag">13D · 13G</AppText>
                  </View>
                  {stakes.map((st, i) => (
                    <View key={st.id}>
                      {i > 0 ? <Divider /> : null}
                      <Row
                        bleed={gutter}
                        style={styles.memberRow}
                        onPress={() => onOpenStake(st)}
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${stakeHeadline(st)}, ${st.schedule === "13D" ? "activist" : "passive"}, filed ${dayWord(st.filed_date)}`}
                        testID={`search-stake-${st.accession_number}`}
                      >
                        <FundLogo name={filerName(st.filer_name)} size={avatarSize} />
                        <View style={styles.rowText}>
                          <AppText variant="bodyStrong" numberOfLines={1}>{filerName(st.filer_name)}</AppText>
                          <AppText variant="caption" numberOfLines={1}>{stakeHeadline(st).replace(`${filerName(st.filer_name)} `, "")}</AppText>
                        </View>
                        <MetaLine parts={[{ text: scheduleTag(st), mono: true, color: st.schedule === "13D" ? colors.accent : undefined }, dayWord(st.filed_date)]} />
                      </Row>
                    </View>
                  ))}
                </View>
              ) : null}
              {funds.length && onOpenFund ? (
                <View testID="search-funds">
                  <View style={[styles.sectionHead, results.data?.length || insiders.length || stakes.length ? styles.sectionGap : null]}>
                    <AppText variant="tag" color={colors.accent} accessibilityRole="header">Funds</AppText>
                    <AppText variant="tag">Reported value</AppText>
                  </View>
                  {funds.map((f, i) => (
                    <View key={f.id}>
                      {i > 0 ? <Divider /> : null}
                      <Row
                        bleed={gutter}
                        style={styles.memberRow}
                        onPress={() => onOpenFund(f)}
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${f.name}${f.manager ? `, ${f.manager}` : ""}, reported ${formatCompactCurrency(f.total_value)} in ${f.positions ?? 0} positions`}
                        testID={`search-fund-${f.slug}`}
                      >
                        <FundLogo name={f.name} logoUrl={f.logo_url} size={avatarSize} />
                        <View style={styles.rowText}>
                          <AppText variant="bodyStrong" numberOfLines={1}>{f.name}</AppText>
                          <AppText variant="caption" numberOfLines={1}>{[f.manager, f.positions !== null ? `${f.positions} positions` : null].filter(Boolean).join(" · ") || "13F holdings"}</AppText>
                        </View>
                        <AppText variant="figure" tabular color={colors.textSecondary}>{formatCompactCurrency(f.total_value)}</AppText>
                        <Ionicons name="chevron-forward" size={15} color={colors.textFaint} />
                      </Row>
                    </View>
                  ))}
                </View>
              ) : null}
              {members.length && onOpenMember ? (
                <View testID="search-members">
                  <View style={[styles.sectionHead, results.data?.length || insiders.length || stakes.length || funds.length ? styles.sectionGap : null]}>
                    <AppText variant="tag" color={colors.accent} accessibilityRole="header">Members of Congress</AppText>
                    <AppText variant="tag">Reported trades</AppText>
                  </View>
                  {members.map((m, i) => (
                    <View key={m.id}>
                      {i > 0 ? <Divider /> : null}
                      <Row
                        bleed={gutter}
                        style={styles.memberRow}
                        onPress={() => onOpenMember(m)}
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${m.full_name}, ${memberLine(m)}, ${m.trade_count} reported trades`}
                        testID={`search-member-${m.id}`}
                      >
                        <MemberPhoto member={m} size={avatarSize} />
                        <View style={styles.rowText}>
                          <AppText variant="bodyStrong" numberOfLines={1}>{m.full_name}</AppText>
                          <AppText variant="caption" numberOfLines={1}>{memberLine(m)}</AppText>
                        </View>
                        <AppText variant="figure" tabular color={colors.textSecondary}>{m.trade_count}</AppText>
                        <Ionicons name="chevron-forward" size={15} color={colors.textFaint} />
                      </Row>
                    </View>
                  ))}
                </View>
              ) : null}
              {canImport ? (
              <View style={styles.importBox}>
                <AppText variant="caption">
                  {candidate} isn’t tracked yet. Import its recent Form 4 filings from SEC EDGAR?
                </AppText>
                <Button
                  title={importing ? "Importing from SEC…" : `Track ${candidate}`}
                  icon="cloud-download-outline"
                  loading={importing}
                  onPress={importTicker}
                />
              </View>
              ) : null}
            </>
          }
        />
      </View>
    </Sheet>
  );
}

/** The same inset hairline as every other list: from where the text starts. */
function Separator() {
  return <Divider inset={avatarSize + avatarGap} />;
}

/** "CEO at GameStop", with "and 2 more" when they file at other companies too. */
function insiderLine(hit: InsiderHit): string {
  const where = affiliationText(hit.role, hit.company.company_name);
  return hit.otherCompanies > 0 ? `${where} and ${hit.otherCompanies} more` : where;
}

/** One insider found by name: the company of their newest filing, who they are there, and their latest open-market trade. */
const InsiderResultRow = memo(function InsiderResultRow({ hit, onOpen }: { hit: InsiderHit; onOpen: (ref: InsiderRef) => void }) {
  const trade = hit.lastTrade;
  const when = trade ? dayWord(trade.day) : dayWord(hit.latestFiled.slice(0, 10));
  const spoken = trade
    ? `${trade.direction > 0 ? "bought" : "sold"} ${formatCompactCurrency(trade.value)} of ${trade.ticker}, ${when}`
    : `last filed ${when}`;
  return (
    <RowPressable
      bleed={gutter}
      style={styles.row}
      onPress={() => onOpen(hit.ref)}
      accessibilityRole="button"
      accessibilityLabel={`Open ${hit.name}, ${insiderLine(hit)}; ${spoken}`}
      accessibilityHint="Opens their insider profile"
      testID={`search-insider-${hit.key}`}
    >
      <TickerAvatar ticker={hit.company.ticker} logoUrl={hit.company.logo_url} />
      <View style={styles.rowText}>
        <AppText variant="bodyStrong" numberOfLines={1}>{hit.name}</AppText>
        <AppText variant="caption" numberOfLines={1}>{insiderLine(hit)}</AppText>
      </View>
      <View style={styles.tradeCol}>
        {trade ? (
          <AppText variant="figure" tabular color={trade.direction > 0 ? colors.buy : colors.sell}>{formatSignedCurrency(trade.value, trade.direction)}</AppText>
        ) : null}
        <MetaLine parts={trade ? [{ text: trade.ticker, mono: true }, when] : [`Filed ${when}`]} />
      </View>
    </RowPressable>
  );
});

/** One search result, memoised: typing another letter redraws only the rows that changed. */
const ResultRow = memo(function ResultRow({
  item,
  opens,
  watched,
  busy,
  onChoose,
}: {
  item: CompanySummary;
  /** The sheet opens companies (the header's search) instead of adding them to the watchlist. */
  opens: boolean;
  watched: boolean;
  busy: boolean;
  onChoose: (company: CompanySummary) => void;
}) {
  return (
    <RowPressable
      bleed={gutter}
      style={styles.row}
      disabled={opens ? false : watched || busy}
      onPress={() => onChoose(item)}
      accessibilityRole="button"
      accessibilityState={{ disabled: opens ? false : watched || busy }}
      accessibilityLabel={`${opens ? "Open" : watched ? "Already watching" : "Add"} ${item.ticker}, ${item.company_name}`}
    >
      <TickerAvatar ticker={item.ticker} logoUrl={item.logo_url} />
      <View style={styles.rowText}>
        <AppText variant="bodyStrong">{item.ticker}</AppText>
        <AppText variant="caption" numberOfLines={1}>
          {item.company_name}
        </AppText>
      </View>
      {opens ? null : (
        <Ionicons
          name={watched ? "checkmark-circle" : "add-circle"}
          size={28}
          color={watched ? colors.textMuted : colors.primary}
        />
      )}
    </RowPressable>
  );
});

const styles = themed(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, paddingHorizontal: gutter, gap: spacing.md },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingLeft: gutter,
    paddingRight: gutter - 10,
    paddingBottom: spacing.md + spacing.xs,
  },
  // The system sheet has no handle strip above the title.
  headerNative: { paddingTop: spacing.lg },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
  },
  input: { flex: 1, minHeight: 52, color: colors.text, ...fonts.regular, fontSize: typeScale.body.fontSize, outlineWidth: 0 },
  message: { paddingHorizontal: 2 },
  list: { paddingBottom: spacing.xl },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    minHeight: 72,
    gap: avatarGap,
  },
  rowText: { flex: 1, gap: 2 },
  tradeCol: { alignItems: "flex-end", gap: 2, maxWidth: "40%" },
  memberRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, minHeight: 64, gap: spacing.md },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 32, paddingTop: spacing.xs },
  sectionGap: { marginTop: spacing.lg },
  bleed: { marginHorizontal: -gutter },
  note: { paddingTop: spacing.lg },
  importBox: {
    marginTop: spacing.lg,
    gap: spacing.md,
    // The sheet is already the card step, so the box on it is the next one up.
    backgroundColor: colors.surfaceRaised,
    borderRadius: card.radius,
    padding: card.padding,
  },
}));
