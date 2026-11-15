import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { FlatList, Linking, RefreshControl, StyleSheet, TextInput, View } from "react-native";
import { AppText } from "../components/AppText";
import { Disclaimer } from "../components/Disclaimer";
import { Concentration, PositionMap, SectorBreakdown, ValueHistory } from "../components/FundCharts";
import { FundLogo } from "../components/FundLogo";
import { HoldingRow } from "../components/HoldingRow";
import { InfoButton } from "../components/InfoButton";
import { PhraseText } from "../components/Lead";
import { Rise, useEntrance } from "../components/Rise";
import { SegmentedControl } from "../components/SegmentedControl";
import { InsiderSkeleton } from "../components/Skeletons";
import { EmptyState, ErrorState } from "../components/StateViews";
import { RowPressable, Touchable } from "../components/Touchable";
import { RowDivider, SectionHeader, useBottomSpace } from "../components/ui";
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
  quarterLabel,
  quarterPositions,
  sectorRows,
  shortDay,
} from "../lib/funds";
import type { AppStackParamList } from "../navigation/types";
import { card, colors, fonts, gutter, lift, radius, sectionGap, spacing, themed } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "Fund">;

/** Changes of one kind shown before "Show all". */
const CHANGES_SHOWN = 3;

const SORTS: { value: HoldingSort; label: string }[] = [
  { value: "weight", label: "Weight" },
  { value: "change", label: "Change" },
  { value: "name", label: "A to Z" },
];

const CHANGE_GROUPS: { kind: ChangeKind; label: string; none: string }[] = [
  { kind: "new", label: "New positions", none: "No new positions" },
  { kind: "exited", label: "Sold out of", none: "Nothing sold entirely" },
  { kind: "added", label: "Added to", none: "Nothing added to" },
  { kind: "trimmed", label: "Reduced", none: "Nothing reduced" },
];

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="micro" numberOfLines={1}>{label}</AppText>
      <AppText style={styles.statValue} tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{value}</AppText>
    </View>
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

type Item = { type: "holding"; key: string; row: PositionRow } | { type: "options"; key: string; count: number };

/** One row of the holdings list, memoised with its tap bound here. */
const HoldingListRow = memo(function HoldingListRow({ row, insiders, onOpen }: { row: PositionRow | ExitRow; insiders: number; onOpen: ((row: PositionRow | ExitRow) => void) | null }) {
  const press = useBound(row, onOpen);
  return <HoldingRow row={row} insiders={insiders} onPress={press} />;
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
  const { fundId } = route.params;
  const now = useNow();
  const bottomSpace = useBottomSpace();
  const { fund, quarters, filings, notSwitchedOn } = useFund(fundId);
  const list = useMemo(() => quarters.data ?? [], [quarters.data]);
  const [chosen, setChosen] = useState<string | null>(null);
  const period = chosen && list.some((q) => q.period === chosen) ? chosen : list[0]?.period ?? null;
  const quarter = list.find((q) => q.period === period) ?? null;
  const before = quarter ? list.find((q) => isPreviousQuarter(q.period, quarter.period)) ?? null : null;
  const id = fund.data?.id ?? "";
  const holdings = useFundHoldings(id, period, before?.period ?? null);

  const [sector, setSector] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<HoldingSort>("weight");
  const [open, setOpen] = useState<Partial<Record<ChangeKind, boolean>>>({});
  // Another quarter is another list: its filter and its opened groups start afresh.
  useEffect(() => {
    setSector(null);
    setOpen({});
  }, [period]);

  const positions = useMemo(
    () => quarterPositions(holdings.current.data ?? [], before && holdings.previous.data ? holdings.previous.data : null),
    [holdings.current.data, holdings.previous.data, before],
  );
  const sectors = useMemo(() => sectorRows(positions.longs), [positions.longs]);
  const shown = useMemo(() => filterPositions(positions.longs, { query, sector, sort }), [positions.longs, query, sector, sort]);
  const searching = query.trim().length > 0;
  const items = useMemo<Item[]>(() => {
    const out: Item[] = shown.map((row) => ({ type: "holding", key: row.key, row }));
    if (positions.options.length > 0 && !sector && !searching) {
      out.push({ type: "options", key: "options", count: positions.options.length });
      for (const row of positions.options) out.push({ type: "holding", key: row.key, row });
    }
    return out;
  }, [shown, positions.options, sector, searching]);

  // "Insiders bought recently" is about now, so it is shown on the newest quarter only.
  const newest = !!period && period === list[0]?.period;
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

  const retry = () => {
    fund.refetch();
    quarters.refetch();
    holdings.current.refetch();
    filings.refetch();
  };

  const renderItem = useCallback(
    ({ item, index }: { item: Item; index: number }) => {
      if (item.type === "options") {
        return (
          <View style={styles.optionsHead} testID="fund-options">
            <SectionHeader title="Options" right={<AppText variant="eyebrow">{`${item.count} line${item.count === 1 ? "" : "s"}`}</AppText>} />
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
          <HoldingListRow row={item.row} insiders={company && item.row.holding.kind === "long" ? insiders.get(company.id) ?? 0 : 0} onOpen={company ? openCompany : null} />
        </View>
      );
    },
    [insiders, openCompany, items],
  );

  if (notSwitchedOn) {
    return (
      <View style={styles.stateScreen}>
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
      <View style={styles.stateScreen}>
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
      <View style={styles.stateScreen}>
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
      <View style={styles.stateScreen}>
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

  const header = (
    <View>
      <Rise enter={enter} index={0} style={styles.hero}>
        <FundLogo name={firm.name} logoUrl={firm.logo_url} size={56} />
        <AppText variant="headline" accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.name} testID="fund-name">
          {firm.name}
        </AppText>
        {firm.manager || firm.descriptor ? (
          <AppText variant="body" color={colors.textSecondary} style={styles.who}>{[firm.manager, firm.descriptor].filter(Boolean).join(" · ")}</AppText>
        ) : null}
        <View style={styles.asOf} accessible accessibilityLabel={`${asOfLine(quarter.period, quarter.filed_date)}. A snapshot, ${age ?? ""}.`}>
          <AppText variant="eyebrow" color={colors.accent} testID="fund-as-of">{asOfLine(quarter.period, quarter.filed_date)}</AppText>
          {age ? <AppText variant="eyebrow">{`A snapshot, ${age}`}</AppText> : null}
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
          <AppText variant="eyebrow" color={colors.accent}>Followed by name</AppText>
          <AppText variant="caption" color={colors.textSecondary} style={styles.noteText}>{firm.note.replace(/^Followed by name\.\s*/, "")}</AppText>
        </View>
      ) : null}

      <Rise enter={enter} index={2} style={styles.stats}>
        <Stat label="Reported value" value={formatCompactCurrency(quarter.total_value)} />
        <Stat label="Positions" value={String(quarter.positions)} />
        <Stat label="Largest position" value={top ? `${formatWeight(top.holding.weight)} ${top.holding.security?.company?.ticker ?? top.holding.security?.ticker ?? ""}`.trim() : "None"} />
        <Stat label="Kept from last quarter" value={quarter.retained_pct === null ? "Not known" : `${Math.round(quarter.retained_pct * 100)}%`} />
        <Stat label="Options listed" value={quarter.options_count ? `${quarter.options_count} line${quarter.options_count === 1 ? "" : "s"}` : "None"} />
        <Stat label={quarter.amended ? "Filed (amended)" : "Filed"} value={shortDay(quarter.filed_date, quarter.period)} />
      </Rise>

      {loadingHoldings && positions.longs.length === 0 ? null : (
        <View style={holdings.current.isPlaceholderData ? styles.stale : null}>
          <View style={styles.section}>
            <SectionHeader title="Portfolio" right={<AppText variant="eyebrow">{`${quarter.positions} position${quarter.positions === 1 ? "" : "s"}`}</AppText>} />
            <PositionMap longs={positions.longs} onOpen={openCompany} />
          </View>

          <View style={styles.section}>
            <SectionHeader title="Sectors" right={<AppText variant="eyebrow">{classified >= 0.9995 ? "All classified" : `${formatWeight(classified, 0)} classified`}</AppText>} />
            <SectorBreakdown rows={sectors} selected={sector} onSelect={setSector} />
          </View>

          <View style={styles.section}>
            <SectionHeader title="Concentration" />
            <Concentration quarter={quarter} />
          </View>

          {list.length > 1 ? (
            <View style={styles.section}>
              <SectionHeader title="Reported value" right={<AppText variant="eyebrow">{`${list.length} quarters`}</AppText>} />
              <ValueHistory quarters={list} period={quarter.period} />
              <AppText variant="micro" style={styles.footnote}>
                Value at each quarter's end. It moves with share prices as well as with what the fund bought and sold, so it is not a return.
              </AppText>
            </View>
          ) : null}

          <View style={styles.section} testID="fund-changes">
            <SectionHeader title="This quarter" right={<AppText variant="eyebrow">{before ? `vs ${quarterLabel(before.period)}` : ""}</AppText>} />
            {!before ? (
              <AppText variant="caption" style={styles.padded}>No earlier quarter on record to compare with, so no changes are claimed.</AppText>
            ) : holdings.previous.isPending ? null : !anyChange ? (
              <AppText variant="caption" style={styles.padded}>No position changed in share count.</AppText>
            ) : (
              changed.map((group) => {
                if (group.rows.length === 0) return null;
                const all = open[group.kind] || group.rows.length <= CHANGES_SHOWN + 1;
                const rows = all ? group.rows : group.rows.slice(0, CHANGES_SHOWN);
                return (
                  <View key={group.kind} style={styles.changeGroup} testID={`fund-changes-${group.kind}`}>
                    <View style={styles.changeHead}>
                      <AppText variant="eyebrow" accessibilityRole="header">{group.label}</AppText>
                      <AppText variant="eyebrow" tabular>{group.rows.length}</AppText>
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
                    {all ? null : <ShowAll label={`Show all ${group.rows.length}`} onPress={() => setOpen((o) => ({ ...o, [group.kind]: true }))} />}
                  </View>
                );
              })
            )}
            {before && anyChange ? (
              <AppText variant="micro" style={styles.footnote}>
                Changes are in share count against the quarter before. A stock split between the two can look like buying or selling.
              </AppText>
            ) : null}
          </View>

          <View style={styles.section}>
            <SectionHeader title="All holdings" right={<AppText variant="eyebrow">{sector || searching ? `${shown.length} of ${positions.longs.length}` : `${positions.longs.length}`}</AppText>} />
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
        holdings.current.isLoadingError ? <ErrorState compact message={errorMessage(holdings.current.error)} onRetry={() => holdings.current.refetch()} /> : null
      }
      ListFooterComponent={
        <View>
          {quarterFilings.length ? (
            <View style={styles.section}>
              <SectionHeader title="Original filings" right={<AppText variant="eyebrow">{quarterLabel(quarter.period)}</AppText>} />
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
  who: { marginTop: spacing.sm, fontSize: 15, lineHeight: 21 },
  asOf: { marginTop: 14, gap: 3 },
  story: { marginTop: 10 },
  quarters: { marginTop: 22 },
  note: { marginHorizontal: gutter, marginTop: 22, backgroundColor: colors.surface, borderRadius: card.inset.radius, padding: card.inset.padding, gap: 6 },
  noteText: { lineHeight: 20 },
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 16,
    marginHorizontal: gutter,
    marginTop: 22,
    ...lift("card"),
    borderRadius: card.radius,
    paddingVertical: 18,
    paddingLeft: 18,
    paddingRight: 6,
  },
  stat: { width: "50%", gap: 3, paddingRight: spacing.md },
  statValue: { ...fonts.monoMedium, fontSize: 15, lineHeight: 20, color: colors.text },
  stale: { opacity: 0.45 },
  section: { paddingTop: sectionGap },
  padded: { paddingHorizontal: gutter },
  footnote: { paddingHorizontal: gutter, marginTop: spacing.md, lineHeight: 18 },
  changeGroup: { marginBottom: spacing.md },
  changeHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: gutter, paddingTop: spacing.md, paddingBottom: 2 },
  showAll: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter, minHeight: 44, paddingRight: spacing.md },
  showAllText: { ...fonts.medium, fontSize: 14, color: colors.textSecondary },
  searchBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginHorizontal: gutter, backgroundColor: colors.surfaceRaised, borderRadius: radius.md, paddingHorizontal: 14 },
  input: { flex: 1, minHeight: 46, color: colors.text, ...fonts.regular, fontSize: 16, outlineWidth: 0 },
  controls: { marginTop: spacing.md },
  filter: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter, marginTop: spacing.md, height: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.primary },
  filterText: { ...fonts.medium, fontSize: 13.5, color: colors.onPrimary },
  optionsHead: { paddingTop: sectionGap, paddingBottom: spacing.sm },
  filing: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: gutter, paddingVertical: 12, minHeight: 64 },
  filingText: { flex: 1, minWidth: 0, gap: 2 },
  filingForm: { color: colors.textMuted },
  foot: { paddingHorizontal: gutter, paddingTop: spacing.xxl, gap: spacing.lg },
  footText: { lineHeight: 18 },
}));
