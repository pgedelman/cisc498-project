import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { FlatList, Linking, RefreshControl, StyleSheet, TextInput, View } from "react-native";
import { AppText } from "../components/AppText";
import { useHeaderSpace } from "../components/Frosted";
import { Disclaimer } from "../components/Disclaimer";
import { type Fact, FactRows } from "../components/FactRows";
import { ValueHistory } from "../components/FundCharts";
import { DONUT, type DonutMode, PortfolioDonut } from "../components/PortfolioDonut";
import { FundLogo } from "../components/FundLogo";
import { HoldingRow } from "../components/HoldingRow";
import { InfoButton } from "../components/InfoButton";
import { PhraseText } from "../components/Lead";
import { Rise, useEntrance } from "../components/Rise";
import { LIST_SHOWN, SeeAll } from "../components/SeeAll";
import { SegmentedControl } from "../components/SegmentedControl";
import { InsiderSkeleton } from "../components/Skeletons";
import { EmptyState, ErrorState } from "../components/StateViews";
import { RowPressable, Touchable } from "../components/Touchable";
import { RowDivider, useBottomSpace } from "../components/ui";
import { blockGap, DetailHeader, sectionGap } from "../components/DetailSection";
import { SplitBar, StatFigure, StatFigures } from "../components/viz";
import { useBound } from "../hooks/useBound";
import { INSIDER_BUY_DAYS, useFund, useFundHoldings, useInsiderBuyers } from "../hooks/useFunds";
import { useNow } from "../hooks/useNow";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { formatCompactCurrency } from "../lib/format";
import {
  ageLine,
  asOfLine,
  type ChangeKind,
  changesOfKind,
  classifiedShare,
  type ExitRow,
  filterPositions,
  formatWeight,
  FUND_NOTES,
  fundLead,
  type FundFiling,
  type HoldingSort,
  holdingName,
  isPreviousQuarter,
  longDay,
  type PositionRow,
  quarterChangeLead,
  quarterLabel,
  quarterPositions,
  sectorRows,
  shortDay,
} from "../lib/funds";
import type { AppStackParamList } from "../navigation/types";
import { colors, fonts, gutter, radius, spacing, themed } from "../theme";
import { HeroTargetMark, heroKey } from "../components/HeroFlight";

type Props = NativeStackScreenProps<AppStackParamList, "Fund">;

/** Changes of one kind shown before "Show all". */
const CHANGES_SHOWN = 3;

const SORTS: { value: HoldingSort; label: string }[] = [
  { value: "weight", label: "Weight" },
  { value: "change", label: "Change" },
  { value: "name", label: "A to Z" },
];

/** The donut's two views: one slice per position, or one per sector. */
const DONUT_MODES: { value: DonutMode; label: string }[] = [
  { value: "holdings", label: "Holdings" },
  { value: "sectors", label: "Sectors" },
];

const CHANGE_GROUPS: { kind: ChangeKind; label: string; none: string }[] = [
  { kind: "new", label: "New positions", none: "No new positions" },
  { kind: "exited", label: "Sold out of", none: "Nothing sold entirely" },
  { kind: "added", label: "Added to", none: "Nothing added to" },
  { kind: "trimmed", label: "Reduced", none: "Nothing reduced" },
];

/** A share of the reported value as a whole percent with one decimal: "62.4%". */
const share = (x: number) => `${(x * 100).toFixed(1)}%`;

/** One report: its form and the day it was filed; opens the original on EDGAR. */
function FilingLink({ filing }: { filing: FundFiling }) {
  const kind = filing.form === "13F-HR" ? "Quarterly report" : filing.amendment_type === "new-holdings" ? "Amendment adding holdings" : "Amendment restating the report";
  return (
    <RowPressable
      onPress={() => Linking.openURL(filing.source_url)}
      style={styles.filing}
      accessibilityRole="link"
      accessibilityLabel={`${kind}, form ${filing.form}, filed ${longDay(filing.filed_date)}${filing.in_effect ? "" : ", replaced by a later amendment"}`}
      accessibilityHint="Opens the original filing on the SEC's site"
      testID={`fund-filing-${filing.accession}`}
    >
      <View style={styles.filingText}>
        <AppText variant="bodyStrong" numberOfLines={1}>{`Filed ${longDay(filing.filed_date)}`}</AppText>
        <AppText variant="caption" numberOfLines={1}>{filing.in_effect ? kind : `${kind} · replaced since`}</AppText>
      </View>
      <AppText variant="mono" tabular style={styles.filingForm}>{filing.form}</AppText>
      <Ionicons name="open-outline" size={16} color={colors.textFaint} />
    </RowPressable>
  );
}

type Item =
  | { type: "holding"; key: string; row: PositionRow }
  | { type: "options"; key: string; count: number }
  /** "See all (N)" under the first eight of a list. */
  | { type: "more"; key: string; count: number; list: "longs" | "options" };

/** One row of the holdings list, memoised with its tap bound here. `max` is the largest weight while the list is ranked by weight. */
const HoldingListRow = memo(function HoldingListRow({ row, insiders, max, onOpen }: { row: PositionRow | ExitRow; insiders: number; max: number | null; onOpen: ((row: PositionRow | ExitRow) => void) | null }) {
  const press = useBound(row, onOpen);
  return <HoldingRow row={row} insiders={insiders} max={max} onPress={press} />;
});

/**
 * One investment firm's 13F: who it is, the day its holdings are from and the
 * day they were filed, the quarter on screen (earlier ones a tap away), the
 * portfolio as a map of positions, by sector, how concentrated it is and how
 * its reported value moved, what changed since the quarter before, and every
 * position it reported, searchable and sortable, with options in a group of
 * their own.
 */
export function FundScreen({ route, navigation }: Props) {
  // On an iPhone the header is frosted and the page starts under it: what does not scroll starts below it.
  const headerSpace = useHeaderSpace();
  const { fundId } = route.params;
  const now = useNow();
  const bottomSpace = useBottomSpace();
  const { id: knownId, fund, quarters, filings, notSwitchedOn } = useFund(fundId);
  const id = knownId || fund.data?.id || "";
  const list = useMemo(() => quarters.data ?? [], [quarters.data]);
  const [chosen, setChosen] = useState<string | null>(null);
  const period = chosen && list.some((q) => q.period === chosen) ? chosen : list[0]?.period ?? null;
  const quarter = list.find((q) => q.period === period) ?? null;
  const before = quarter ? list.find((q) => isPreviousQuarter(q.period, quarter.period)) ?? null : null;
  const holdings = useFundHoldings(id, period, before?.period ?? null);

  const [sector, setSector] = useState<string | null>(null);
  const [donutMode, setDonutMode] = useState<DonutMode>("holdings");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<HoldingSort>("weight");
  const [open, setOpen] = useState<Partial<Record<ChangeKind, boolean>>>({});
  /** Which of the long lists (every holding, the options) has been opened past its first eight. */
  const [allOf, setAllOf] = useState<{ longs?: boolean; options?: boolean }>({});
  // Another quarter is another list: its filter and its opened groups start afresh.
  useEffect(() => {
    setSector(null);
    setOpen({});
    setAllOf({});
  }, [period]);

  const positions = useMemo(
    () => quarterPositions(holdings.current.data ?? [], before && holdings.previous.data ? holdings.previous.data : null),
    [holdings.current.data, holdings.previous.data, before],
  );
  const sectors = useMemo(() => sectorRows(positions.longs), [positions.longs]);
  const shown = useMemo(() => filterPositions(positions.longs, { query, sector, sort }), [positions.longs, query, sector, sort]);
  const searching = query.trim().length > 0;
  const items = useMemo<Item[]>(() => {
    // Eight holdings, then "See all": a search or a sector shows every match.
    const cut = (rows: PositionRow[], list: "longs" | "options", whole: boolean) => {
      const capped = !whole && rows.length > LIST_SHOWN + 1;
      const out: Item[] = (capped ? rows.slice(0, LIST_SHOWN) : rows).map((row) => ({ type: "holding", key: row.key, row }));
      if (capped) out.push({ type: "more", key: `more-${list}`, count: rows.length, list });
      return out;
    };
    const out = cut(shown, "longs", !!allOf.longs || !!sector || searching);
    if (positions.options.length > 0 && !sector && !searching) {
      out.push({ type: "options", key: "options", count: positions.options.length });
      out.push(...cut(positions.options, "options", !!allOf.options));
    }
    return out;
  }, [shown, positions.options, sector, searching, allOf]);

  // "Insiders bought recently" is about now, so it is shown on the newest quarter only.
  // While another quarter loads, the rows on screen are the old quarter's: not asked about yet.
  const newest = !!period && period === list[0]?.period && !holdings.current.isPlaceholderData;
  const companyIds = useMemo(() => (newest ? positions.longs.map((r) => r.holding.security?.company?.id ?? "").filter(Boolean) : []), [newest, positions.longs]);
  const insiders = useInsiderBuyers(id, period, companyIds);

  const enter = useEntrance(`fund-${fundId}`, !fund.isPending && !quarters.isPending && !holdings.current.isPending);
  const openCompany = useCallback(
    (row: PositionRow | ExitRow) => {
      const company = row.holding.security?.company;
      if (company) navigation.navigate("CompanyDetail", { companyId: company.id, ticker: company.ticker });
    },
    [navigation],
  );

  useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => <InfoButton title="Funds and Form 13F" lines={FUND_NOTES} /> });
  }, [navigation]);
  const seeAll = useCallback((list: "longs" | "options") => setAllOf((a) => ({ ...a, [list]: true })), []);
  // In weight order the holdings list is a bar chart: each row's bar is its weight against the largest position's.
  // Sorted by change or by name a length would compare nothing with its neighbours, so there is no bar.
  const topWeight = sort === "weight" ? positions.longs[0]?.holding.weight ?? null : null;

  const retry = () => {
    fund.refetch();
    quarters.refetch();
    holdings.current.refetch();
    filings.refetch();
  };

  const renderItem = useCallback(
    ({ item, index }: { item: Item; index: number }) => {
      if (item.type === "more") {
        return <SeeAll count={item.count} label={item.list === "options" ? "option lines" : "holdings"} onPress={() => seeAll(item.list)} testID={`fund-see-all-${item.list}`} />;
      }
      if (item.type === "options") {
        return (
          <View style={styles.optionsHead} testID="fund-options">
            <DetailHeader title="Options" right={<AppText variant="tag">{`${item.count} line${item.count === 1 ? "" : "s"}`}</AppText>} />
            <AppText variant="caption" style={styles.padded}>
              Puts and calls are listed with the value of the shares they cover, not what the options cost. They are in no total or weight above.
            </AppText>
          </View>
        );
      }
      const company = item.row.holding.security?.company;
      // The hairline sits between two positions, never against the heading of the options group.
      const divided = index > 0 && items[index - 1]?.type === "holding";
      return (
        <View>
          {divided ? <RowDivider /> : null}
          <HoldingListRow
            row={item.row}
            insiders={company && item.row.holding.kind === "long" ? insiders.get(company.id) ?? 0 : 0}
            max={item.row.holding.kind === "long" ? topWeight : null}
            onOpen={company ? openCompany : null}
          />
        </View>
      );
    },
    [insiders, openCompany, items, seeAll, topWeight],
  );

  if (notSwitchedOn) {
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        <EmptyState
          label="Not switched on yet"
          title="Fund holdings aren't switched on yet"
          message="The backend that collects the holdings investment firms report on Form 13F has not been set up for this project yet."
        />
      </View>
    );
  }
  if (waitingForConnection(fund) || (!!id && waitingForConnection(quarters))) {
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        <ErrorState message={OFFLINE_MESSAGE} onRetry={retry} />
      </View>
    );
  }
  // The quarters wait for the fund's id: a fund that did not load must not leave the page on its skeleton.
  if (fund.isPending || (!fund.isLoadingError && quarters.isPending)) return <InsiderSkeleton />;
  if (fund.isLoadingError || quarters.isLoadingError) {
    const error = fund.error ?? quarters.error;
    const missing = (error as { status?: number } | null)?.status === 404;
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        {missing ? (
          <EmptyState label="No match" title="This fund isn't in the app's records" message="The app follows a short list of investment firms whose 13F holdings are concentrated enough to read." />
        ) : (
          <ErrorState message={errorMessage(error)} onRetry={retry} />
        )}
      </View>
    );
  }

  const firm = fund.data;
  if (!quarter) {
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        <EmptyState title={`No holdings report on record for ${firm.name}`} message="A fund's holdings appear here once one of its quarterly 13F reports has been read." />
      </View>
    );
  }

  const top = positions.longs[0];
  const age = ageLine(quarter.period, now);
  const classified = classifiedShare(sectors);
  const quarterFilings = (filings.data ?? []).filter((f) => f.period === quarter.period);
  const loadingHoldings = holdings.current.isPending || (holdings.current.isPlaceholderData && holdings.current.isFetching);
  const changed = CHANGE_GROUPS.map((g) => ({ ...g, rows: changesOfKind(positions.longs, positions.exits, g.kind) }));
  const anyChange = changed.some((g) => g.rows.length > 0);
  // The quarter in one sentence and one bar, from the same lists shown under it.
  const count = (kind: ChangeKind) => changed.find((g) => g.kind === kind)?.rows.length ?? 0;
  const counts = { opened: count("new"), added: count("added"), trimmed: count("trimmed"), exited: count("exited") };
  const quarterLead = quarterChangeLead(counts);

  // The page's headline figures: how concentrated the fund is and how much of it stayed. The hero's sentence
  // already has the reported value, the positions and (past ten of them) the ten largest's share, and for a fund of
  // ten or fewer it names the largest position: none of those is a figure again. Everything else the old grid said
  // is under "Report details", lower down.
  const topTicker = top ? top.holding.security?.company?.ticker ?? top.holding.security?.ticker ?? "" : "";
  const largestAsFigure = quarter.positions > 10;
  const fiveAsFigure = quarter.positions > 5;
  const kept = quarter.retained_pct === null ? null : `${Math.round(quarter.retained_pct * 100)}%`;
  const details: (Fact | null)[] = [
    { label: "Reported value", value: formatCompactCurrency(quarter.total_value) },
    { label: "Positions", value: String(quarter.positions) },
    largestAsFigure ? null : { label: "Largest position", value: top ? `${formatWeight(top.holding.weight)} ${topTicker}`.trim() : "None" },
    quarter.positions > 1 && !fiveAsFigure ? { label: "Largest five", value: share(quarter.top5_pct) } : null,
    quarter.positions > 5 ? { label: "Largest ten", value: share(quarter.top10_pct) } : null,
    kept === null ? { label: "Kept from last quarter", value: "Not known" } : null,
    { label: "Options listed", value: quarter.options_count ? `${quarter.options_count} line${quarter.options_count === 1 ? "" : "s"}` : "None" },
    { label: "Filed", value: shortDay(quarter.filed_date, quarter.period), note: quarter.amended ? "amended" : undefined },
  ];

  const header = (
    <View>
      <Rise enter={enter} index={0} style={styles.hero}>
        {/* Where a fund's logo tapped in a row lands. */}
        <HeroTargetMark heroKey={heroKey("fund", fundId)} size={56} draw={(size) => <FundLogo name={firm.name} logoUrl={firm.logo_url} size={size} />} />
        <AppText variant="headline" accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.name} testID="fund-name">
          {firm.name}
        </AppText>
        {firm.manager || firm.descriptor ? (
          <AppText variant="body" color={colors.textSecondary} style={styles.who}>{[firm.manager, firm.descriptor].filter(Boolean).join(" · ")}</AppText>
        ) : null}
        <View style={styles.asOf} accessible accessibilityLabel={`${asOfLine(quarter.period, quarter.filed_date)}. A snapshot, ${age ?? ""}.`}>
          <AppText variant="tag" color={colors.accent} testID="fund-as-of">{asOfLine(quarter.period, quarter.filed_date)}</AppText>
          {age ? <AppText variant="tag">{`A snapshot, ${age}`}</AppText> : null}
        </View>
        <PhraseText phrase={fundLead(quarter, top ? holdingName(top.holding) : null)} variant="story" style={styles.story} />
      </Rise>

      {list.length > 1 ? (
        <Rise enter={enter} index={1} style={styles.quarters}>
          <SegmentedControl
            variant="chips"
            options={list.map((q) => ({ value: q.period, label: quarterLabel(q.period) }))}
            value={quarter.period}
            onChange={setChosen}
            inset={gutter}
          />
        </Rise>
      ) : null}

      {firm.note ? (
        <View style={styles.note} testID="fund-note">
          <AppText variant="tag" color={colors.accent}>Followed by name</AppText>
          <AppText variant="caption" color={colors.textSecondary} style={styles.noteText}>{firm.note.replace(/^Followed by name\.\s*/, "")}</AppText>
        </View>
      ) : null}

      {/* The portfolio leads, right under the quarter: on a 390x844 phone the whole ring is on the first screen. */}
      {loadingHoldings && positions.longs.length === 0 ? (
        <View style={styles.section} accessible accessibilityLabel="Loading" accessibilityRole="progressbar" testID="fund-donut-loading">
          <DetailHeader title="Portfolio" />
          <View style={styles.donutLoading}>
            <View style={styles.ringSkeleton} />
          </View>
        </View>
      ) : positions.longs.length > 0 ? (
        <View style={[styles.section, holdings.current.isPlaceholderData ? styles.stale : null]}>
          <DetailHeader title="Portfolio" right={<SegmentedControl options={DONUT_MODES} value={donutMode} onChange={setDonutMode} />} />
          <PortfolioDonut mode={donutMode} longs={positions.longs} sectors={sectors} sector={sector} onSector={setSector} onOpen={openCompany} />
          {donutMode === "sectors" ? (
            <AppText variant="tag" style={styles.donutFoot}>{classified >= 0.9995 ? "Every holding has a sector" : `${formatWeight(classified, 0)} of the value has a sector`}</AppText>
          ) : null}
        </View>
      ) : null}

      {/* Under the ring, what it cannot say at a glance: how much sits in the largest positions, and how much of the book stayed. */}
      <Rise enter={enter} index={3}>
        <StatFigures style={styles.figures}>
          {/* From the holdings themselves: while they load (or another quarter's are still on screen) its place is kept, never another quarter's figure. */}
          {largestAsFigure && (top || loadingHoldings) ? (
            <StatFigure
              value={top ? formatWeight(top.holding.weight) : ""}
              unit={top && !holdings.current.isPlaceholderData ? topTicker || undefined : undefined}
              label="Largest position"
              loading={!top || holdings.current.isPlaceholderData}
            />
          ) : null}
          {fiveAsFigure ? <StatFigure value={share(quarter.top5_pct)} label="In the largest five" /> : null}
          {kept ? <StatFigure value={kept} label="Kept from last quarter" /> : null}
        </StatFigures>
      </Rise>

      {loadingHoldings && positions.longs.length === 0 ? null : (
        <View style={holdings.current.isPlaceholderData ? styles.stale : null}>

          {list.length > 1 ? (
            <View style={styles.section}>
              <DetailHeader title="Reported value" right={<AppText variant="tag">{`${list.length} quarters`}</AppText>} />
              <ValueHistory quarters={list} period={quarter.period} />
              <AppText variant="label" style={styles.footnote}>Value at each quarter's end. Not a return.</AppText>
            </View>
          ) : null}

          <View style={styles.section} testID="fund-changes">
            <DetailHeader title="This quarter" right={<AppText variant="tag">{before ? `vs ${quarterLabel(before.period)}` : ""}</AppText>} />
            {!before ? (
              <AppText variant="caption" style={styles.padded}>No earlier quarter on record to compare with, so no changes are claimed.</AppText>
            ) : holdings.previous.isPending ? null : !anyChange || !quarterLead ? (
              <AppText variant="caption" style={styles.padded}>No position changed in share count.</AppText>
            ) : (
              <>
                {/* The quarter as one sentence and its picture: the four counts as one bar, buying first. The lists under it are those four, so their headings do not count again. */}
                <View style={styles.quarterLead} testID="fund-quarter-lead">
                  <PhraseText phrase={quarterLead} variant="story" />
                  <SplitBar
                    decorative
                    style={styles.split}
                    parts={[
                      { value: counts.opened, name: "new", tone: "buy", figure: counts.opened },
                      { value: counts.added, name: "added to", tone: "buy", figure: counts.added },
                      { value: counts.trimmed, name: "reduced", tone: "sell", figure: counts.trimmed },
                      { value: counts.exited, name: "sold out", tone: "sell", figure: counts.exited },
                    ]}
                  />
                </View>
                {changed.map((group) => {
                  if (group.rows.length === 0) return null;
                  const all = open[group.kind] || group.rows.length <= CHANGES_SHOWN + 1;
                  const rows = all ? group.rows : group.rows.slice(0, CHANGES_SHOWN);
                  return (
                    <View key={group.kind} style={styles.changeGroup} testID={`fund-changes-${group.kind}`}>
                      <View style={styles.changeHead}>
                        <AppText variant="tag" accessibilityRole="header">{group.label}</AppText>
                      </View>
                      {rows.map((row, i) => {
                        const company = row.holding.security?.company;
                        return (
                          <View key={row.key}>
                            {i > 0 ? <RowDivider /> : null}
                            <HoldingRow row={row} variant="change" onPress={company ? () => openCompany(row) : undefined} />
                          </View>
                        );
                      })}
                      {all ? null : <SeeAll count={group.rows.length} label={group.label.toLowerCase()} onPress={() => setOpen((o) => ({ ...o, [group.kind]: true }))} testID={`fund-see-all-${group.kind}`} />}
                    </View>
                  );
                })}
              </>
            )}
          </View>

          <View style={styles.section}>
            <DetailHeader title="All holdings" right={<AppText variant="tag">{sector || searching ? `${shown.length} of ${positions.longs.length}` : `${positions.longs.length}`}</AppText>} />
            <View style={styles.searchBox}>
              <Ionicons name="search" size={17} color={colors.textMuted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="Search this fund's holdings"
                placeholderTextColor={colors.placeholder}
                style={styles.input}
                returnKeyType="search"
                clearButtonMode="while-editing"
                maxFontSizeMultiplier={1.3}
                accessibilityLabel="Search this fund's holdings by ticker or name"
                testID="fund-search"
              />
            </View>
            <View style={styles.controls}>
              <SegmentedControl variant="chips" options={SORTS} value={sort} onChange={setSort} inset={gutter} />
            </View>
            {sector ? (
              <Touchable
                onPress={() => setSector(null)}
                haptic="tick"
                scale={0.97}
                style={styles.filter}
                hitSlop={{ top: 6, bottom: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`Showing ${sector} only. Show every holding`}
                testID="fund-sector-filter"
              >
                <AppText style={styles.filterText}>{sector}</AppText>
                <Ionicons name="close" size={14} color={colors.onPrimary} />
              </Touchable>
            ) : null}
            {shown.length === 0 && positions.longs.length > 0 ? (
              <EmptyState compact label="No match" title={searching ? `Nothing matches “${query.trim()}”` : `No holdings in ${sector}`} message="Try the ticker, or fewer letters of the name." actionLabel="Show every holding" onAction={() => { setQuery(""); setSector(null); }} />
            ) : null}
          </View>
        </View>
      )}
    </View>
  );

  return (
    <FlatList<Item>
      contentInsetAdjustmentBehavior="automatic"
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: bottomSpace }}
      data={loadingHoldings && positions.longs.length === 0 ? [] : items}
      keyExtractor={(item) => item.key}
      ListHeaderComponent={header}
      renderItem={renderItem}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      initialNumToRender={10}
      maxToRenderPerBatch={8}
      windowSize={9}
      removeClippedSubviews
      ListEmptyComponent={
        holdings.current.isLoadingError ? <ErrorState compact message={errorMessage(holdings.current.error)} onRetry={() => holdings.current.refetch()} /> : undefined
      }
      ListFooterComponent={
        <View>
          {/* What the grid at the top of the page used to hold, and the headline figures do not: plain rows, nothing lost. */}
          <View style={styles.section} testID="fund-details">
            <DetailHeader title="Report details" right={<AppText variant="tag">{quarterLabel(quarter.period)}</AppText>} />
            <FactRows facts={details} />
          </View>
          {quarterFilings.length ? (
            <View style={styles.section}>
              <DetailHeader title="Original filings" right={<AppText variant="tag">{quarterLabel(quarter.period)}</AppText>} />
              {quarterFilings.map((f, i) => (
                <View key={f.id}>
                  {i > 0 ? <RowDivider /> : null}
                  <FilingLink filing={f} />
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.foot}>
            <AppText variant="micro" style={styles.footText}>
              {`From the Form 13F ${firm.name} filed with the SEC for the quarter ended ${longDay(quarter.period)}. It lists long US-listed positions on that day only: no short positions, cash, bonds or most foreign shares, and nothing bought or sold since. Weights are shares of the reported value.${newest ? ` "Insiders bought" marks a holding whose own insiders bought on the open market in the last ${INSIDER_BUY_DAYS} days, from the app's insider filings.` : ""}`}
            </AppText>
            <Disclaimer />
          </View>
        </View>
      }
      refreshControl={<RefreshControl refreshing={holdings.current.isRefetching && !holdings.current.isPlaceholderData} onRefresh={retry} tintColor={colors.textMuted} />}
    />
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { backgroundColor: colors.background },
  stateScreen: { flex: 1, backgroundColor: colors.background },
  hero: { paddingHorizontal: gutter, paddingTop: spacing.sm },
  name: { marginTop: spacing.lg },
  who: { marginTop: spacing.sm },
  asOf: { marginTop: 14, gap: 3 },
  story: { marginTop: 10 },
  quarters: { marginTop: 22 },
  // No box: a brass label and its words, on the page.
  note: { marginHorizontal: gutter, marginTop: blockGap + spacing.sm, gap: 6 },
  noteText: { lineHeight: 20 },
  // The headline figures, on the page with no box, a section's space under the portfolio (the ring is the hero).
  figures: { marginHorizontal: gutter, marginTop: sectionGap },
  // A section's verdict and the picture of it: the sentence, then its bar a breath under it, then a block before the lists.
  quarterLead: { paddingHorizontal: gutter, marginBottom: blockGap },
  split: { marginTop: 10 },
  stale: { opacity: 0.45 },
  section: { paddingTop: sectionGap },
  // The ring's room while the holdings load, so nothing under it moves when they land.
  donutLoading: { alignItems: "center", paddingVertical: spacing.sm },
  ringSkeleton: { width: DONUT.size, height: DONUT.size, borderRadius: DONUT.size / 2, borderWidth: DONUT.ring, borderColor: colors.surfaceRaised, opacity: 0.7 },
  donutFoot: { paddingHorizontal: gutter, paddingTop: spacing.sm },
  padded: { paddingHorizontal: gutter },
  footnote: { paddingHorizontal: gutter, marginTop: spacing.md, lineHeight: 18 },
  changeGroup: { marginBottom: spacing.md },
  changeHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: gutter, paddingTop: spacing.md, paddingBottom: 2 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginHorizontal: gutter, backgroundColor: colors.surfaceRaised, borderRadius: radius.md, paddingHorizontal: 14 },
  input: { flex: 1, minHeight: 46, color: colors.text, ...fonts.regular, fontSize: 15, outlineWidth: 0 },
  controls: { marginTop: spacing.md },
  filter: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter, marginTop: spacing.md, height: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.primary },
  filterText: { ...fonts.medium, fontSize: 13, lineHeight: 18, color: colors.onPrimary },
  optionsHead: { paddingTop: sectionGap, paddingBottom: spacing.sm },
  filing: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: gutter, paddingVertical: 12, minHeight: 64 },
  filingText: { flex: 1, minWidth: 0, gap: 2 },
  filingForm: { color: colors.textMuted },
  foot: { paddingHorizontal: gutter, paddingTop: spacing.xxl, gap: spacing.lg },
  footText: { lineHeight: 18 },
}));
