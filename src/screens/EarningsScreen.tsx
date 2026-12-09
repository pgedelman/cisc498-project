import { useNavigation } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import { earningsRange, prefetchEarnings } from "../lib/prefetch";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Platform, ScrollView, SectionList, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../components/AppText";
import { useTabBarSpace } from "../components/Frosted";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { EarningsCalendar } from "../components/EarningsCalendar";
import { type CountOption, EarningsControlRow } from "../components/EarningsControls";
import { EarningsResultRow } from "../components/EarningsResultRow";
import { EarningsRow } from "../components/EarningsRow";
import { EarningsSummary } from "../components/EarningsSummary";
import { HeaderActions } from "../components/HeaderActions";
import { type Entrance, Rise, useEntrance } from "../components/Rise";
import { Sheet } from "../components/Sheet";
import { CalendarSkeleton, EarningsListSkeleton } from "../components/Skeletons";
import { EmptyState, ErrorState } from "../components/StateViews";
import { IconButton, RowDivider, ScreenHeader } from "../components/ui";
import { useBound } from "../hooks/useBound";
import { useEarningsCalendar, useEarningsHistory, useInsidersBefore, useUsualMoves } from "../hooks/useEarnings";
import { useSparklines } from "../hooks/usePrices";
import { useWatchlist } from "../hooks/useWatchlist";
import { type CalendarView, dayHeading, type EarningsEvent, earningsOutcome, localDay, prepareCalendar } from "../lib/earnings";
import {
  dayWord,
  defaultDay,
  type EarningsFilter,
  FILTER_DAY_MIN,
  HOUR_BUCKET_LABEL,
  hourLabel,
  type InsidersBefore,
  isBigMover,
  type PastResult,
  passesFilter,
  type Reaction,
  reportReaction,
  splitByHour,
  type TrackRecord,
  trackRecord,
  type UsualMove,
} from "../lib/earningsInsight";
import { shortDay, weekdayShort } from "../lib/dates";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { blockGap, colors, gutter, spacing, themed, typeScale } from "../theme";

/** The day picker's value for "every day". */
const WEEK = "week";

/** The two weeks the screen shows, first in its row of controls. */
const VIEWS: CountOption<CalendarView>[] = [
  { value: "upcoming", label: "This week", accessibilityLabel: "This week: companies reporting in the next 7 days", testID: "earnings-view-upcoming" },
  { value: "reported", label: "Just reported", accessibilityLabel: "Just reported: results from the last 7 days", testID: "earnings-view-reported" },
];

/** A group in the list: an hour of one day ("Before the open"), or a day of the week ("Today"). */
type Section = { key: string; title: string; count: number; data: EarningsEvent[]; /** "Thu, Nov 19" beside a day called "Today" or "Tomorrow". */ date?: string };

/** One company in the list, memoised with its tap bound here. */
const EarningsListRow = memo(function EarningsListRow({
  event,
  index,
  enter,
  today,
  when,
  reaction,
  record,
  bigMove,
  insiders,
  contextLoading,
  onOpen,
  lead,
}: {
  event: EarningsEvent;
  contextLoading: boolean;
  index: number;
  enter: Entrance;
  today: string;
  when: string | null;
  reaction: Reaction | null;
  record: TrackRecord | null;
  bigMove: UsualMove | null;
  insiders: InsidersBefore | null | undefined;
  onOpen: (event: EarningsEvent) => void;
  /** The biggest report of its group: set with a little more presence. */
  lead: boolean;
}) {
  const press = useBound(event, onOpen)!;
  const result = earningsOutcome(event) !== "pending";
  return (
    <Rise enter={enter} index={index}>
      {result ? (
        <EarningsResultRow event={event} reaction={reaction} when={when} onPress={press} />
      ) : (
        <EarningsRow event={event} today={today} when={when} record={record} bigMove={bigMove} insiders={insiders} contextLoading={contextLoading} lead={lead} onPress={press} />
      )}
    </Rise>
  );
});

/** A group's first company leads it when it is a large company (market value known, $10 billion or more). */
const LEAD_MIN_CAP = 10_000_000_000;

const keyOf = (e: EarningsEvent) => `${e.company_id}-${e.fiscal_year}-${e.fiscal_quarter}`;

const AnimatedSectionList = Animated.createAnimatedComponent(SectionList<EarningsEvent, Section>);

const FILTER_EMPTY: Record<Exclude<EarningsFilter, "all">, { title: string; message: string }> = {
  movers: { title: "No big movers here", message: "Big movers have moved 8% or more, on average, after their last reports." },
  insiders: { title: "No insider bought before these reports", message: "Insiders bought shows open-market buys in the 90 days before a report." },
  watchlist: { title: "None of your companies report here", message: "Companies you follow appear here when they report." },
};

const FILTER_NAME: Record<Exclude<EarningsFilter, "all">, string> = { movers: "Big movers", insiders: "Insiders bought", watchlist: "My watchlist" };

/** "today", "tomorrow", "on Wed": a day inside a sentence. */
const inPhrase = (day: string, today: string) => {
  const w = dayWord(day, today);
  return w === "Today" || w === "Tomorrow" || w === "Yesterday" ? w.toLowerCase() : `on ${w}`;
};

/**
 * Which reports matter this week, content first: one row of controls (which
 * week, which day, what to keep), then the list. A day is
 * split before the open and after the close; the whole week is split by day.
 * Every group is sorted by company size, so the biggest names lead. Each row
 * carries one line of context in words. Just reported has the same shape,
 * each result with one headline number and its word. The calendar button
 * opens the same week as a wall of logos.
 */
export function EarningsScreen() {
  // On an iPhone the tab bar is frosted and the list runs on under it: its end clears the bar.
  const barSpace = useTabBarSpace();
  const navigation = useNavigation();
  const [view, setView] = useState<CalendarView>("upcoming");
  const [filter, setFilter] = useState<EarningsFilter>("all");
  /** The day picked by hand; undefined until then (the default day is used). */
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [note, setNote] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const calendar = useEarningsCalendar(...earningsRange(view));
  // Once this view has its week, fetch the other one, so switching between the two tabs never waits.
  const queryClient = useQueryClient();
  const loaded = calendar.isSuccess;
  useEffect(() => {
    if (loaded) void prefetchEarnings(queryClient, view === "upcoming" ? "reported" : "upcoming");
  }, [loaded, view, queryClient]);
  const today = localDay(0);
  const tomorrow = localDay(1);
  const yesterday = localDay(-1);
  const upcoming = view === "upcoming";
  const all = useMemo(() => prepareCalendar(calendar.data ?? [], view, false, today), [calendar.data, view, today]);
  const events = useMemo(() => all.flatMap((s) => s.data), [all]);

  // This week: each company's record, how far it usually moves, and who bought before.
  const history = useEarningsHistory(upcoming ? events.map((e) => e.company_id) : []);
  const moves = useUsualMoves(upcoming ? history.data : undefined);
  const reports = useMemo(() => (upcoming ? events.map((e) => ({ company_id: e.company_id, report_date: e.report_date })) : []), [upcoming, events]);
  const insidersQuery = useInsidersBefore(reports);
  const insiders = useMemo(() => insidersQuery.data ?? new Map<string, InsidersBefore>(), [insidersQuery.data]);
  const records = useMemo(() => {
    const out = new Map<string, TrackRecord>();
    for (const [id, rows] of history.data ?? new Map<string, PastResult[]>()) out.set(id, trackRecord(rows));
    return out;
  }, [history.data]);
  // The context line's facts (record against estimates, buys before the report) are still loading.
  const contextLoading = upcoming && (history.isLoading || insidersQuery.isLoading);
  const watchlist = useWatchlist();
  const watched = useMemo(() => new Set((watchlist.data ?? []).map((w) => w.company?.id).filter((id): id is string => !!id)), [watchlist.data]);

  // Just reported: how the stock moved on each result (stored closes; sparklines are capped at 200).
  const reportedIds = upcoming ? [] : events.map((e) => e.company_id).slice(0, 200);
  const sparks = useSparklines(reportedIds, 15);
  const reactions = useMemo(() => {
    const out = new Map<string, Reaction | null>();
    if (upcoming || !sparks.data) return out;
    for (const e of events) {
      const line = sparks.data[e.company_id];
      out.set(e.company_id, line ? reportReaction(line.days, line.closes, e.report_date, e.hour) : null);
    }
    return out;
  }, [upcoming, sparks.data, events]);

  // What to keep: plain words, each with its live count over the whole week. A chip with nothing to keep is not offered.
  const ctx = useMemo(() => ({ moves, insiders, watchlist: watched }), [moves, insiders, watched]);
  const counts = useMemo(() => {
    const n = (f: EarningsFilter) => events.filter((e) => passesFilter(e, f, ctx)).length;
    return { insiders: upcoming ? n("insiders") : 0, movers: upcoming ? n("movers") : 0, watchlist: n("watchlist") };
  }, [events, ctx, upcoming]);
  const filters = useMemo(() => {
    const out: CountOption<EarningsFilter>[] = [{ value: "all", label: "All", accessibilityLabel: "All companies", testID: "earnings-filter-all" }];
    const add = (value: Exclude<EarningsFilter, "all">, n: number, said: string) => {
      if (n > 0) out.push({ value, label: FILTER_NAME[value], count: n, accessibilityLabel: `${FILTER_NAME[value]}, ${n} ${n === 1 ? "company" : "companies"}${said}`, testID: `earnings-filter-${value}` });
    };
    add("insiders", counts.insiders, ", open-market buys in the 90 days before the report");
    add("movers", counts.movers, ", usually move 8% or more after reports");
    add("watchlist", counts.watchlist, "");
    return out;
  }, [counts]);
  // A chip that has gone (an emptied watchlist, the other tab) falls back to All.
  const activeFilter: EarningsFilter = filters.some((f) => f.value === filter) ? filter : "all";
  // Biggest first in every group (prepareCalendar); in Just reported, results that are in come before those still to come.
  const filtered = useMemo(
    () =>
      all.map((s) => {
        const data = activeFilter === "all" ? s.data : s.data.filter((e) => passesFilter(e, activeFilter, ctx));
        return { ...s, data: upcoming ? data : [...data].sort((a, b) => Number(earningsOutcome(a) === "pending") - Number(earningsOutcome(b) === "pending")) };
      }),
    [all, activeFilter, ctx, upcoming],
  );

  // Which day: picked by hand, else today (or the next day with reports; the latest with results in Just reported).
  const fallback = useMemo(() => defaultDay(all, view, today) ?? WEEK, [all, view, today]);
  const day = picked !== undefined && (picked === WEEK || all.some((d) => d.day === picked)) ? picked : fallback;
  const dayCount = (d: string) => filtered.find((s) => s.day === d)?.data.length ?? 0;
  const days: CountOption<string>[] = useMemo(
    () => [
      { value: WEEK, label: "Week", accessibilityLabel: upcoming ? "The whole week" : "The past week", testID: "earnings-day-week" },
      ...filtered.map((s) => ({
        value: s.day,
        label: dayWord(s.day, today),
        count: s.data.length,
        accessibilityLabel: `${dayHeading(s.day, today, tomorrow, yesterday)}, ${s.data.length} ${s.data.length === 1 ? "report" : "reports"}`,
        testID: `earnings-day-${s.day}`,
      })),
    ],
    [filtered, today, tomorrow, yesterday, upcoming],
  );

  const sections: Section[] = useMemo(() => {
    if (day === WEEK) {
      return filtered
        .filter((s) => s.data.length > 0)
        .map((s) => {
          const title = dayHeading(s.day, today, tomorrow, yesterday);
          // "Today" and "Tomorrow" also carry their date, quietly; a heading that is a date already says it.
          const date = /^(Today|Tomorrow|Yesterday)$/.test(title) ? `${weekdayShort(s.day)}, ${shortDay(s.day, today)}` : undefined;
          return { key: s.day, title, date, count: s.data.length, data: s.data };
        });
    }
    const one = filtered.find((s) => s.day === day)?.data ?? [];
    return splitByHour(one).map((g) => ({ key: `${day}-${g.bucket}`, title: HOUR_BUCKET_LABEL[g.bucket], count: g.data.length, data: g.data }));
  }, [day, filtered, today, tomorrow, yesterday]);

  const enter = useEntrance("earnings", !calendar.isPending);
  // A row's place in the whole list (sections count on), for the order rows rise in.
  const offsets = useMemo(() => {
    const map = new Map<string, number>();
    let n = 0;
    for (const s of sections) {
      map.set(s.key, n);
      n += s.data.length;
    }
    return map;
  }, [sections]);

  const changeView = (v: CalendarView) => {
    setView(v);
    setPicked(undefined);
    setNote(null);
  };
  const pickDay = (d: string) => {
    setPicked(d);
    setNote(null);
  };
  const changeFilter = (f: EarningsFilter) => {
    setFilter(f);
    setNote(null);
    if (f === "all" || day === WEEK) return;
    // Too few on the chosen day: show the whole week, and say so.
    const onDay = all.find((s) => s.day === day)?.data.filter((e) => passesFilter(e, f, ctx)).length ?? 0;
    const inWeek = events.filter((e) => passesFilter(e, f, ctx)).length;
    if (onDay < FILTER_DAY_MIN && inWeek > onDay) {
      setPicked(WEEK);
      setNote(`Showing the whole week: ${onDay === 0 ? "none" : `only ${onDay}`} ${inPhrase(day, today)}.`);
    }
  };

  const pull = useBrandRefresh(calendar.isRefetching, () => calendar.refetch());
  const openEvent = useCallback(
    (e: EarningsEvent) => navigation.navigate("CompanyDetail", { companyId: e.company_id, ticker: e.ticker }),
    [navigation],
  );

  const empty =
    activeFilter !== "all"
      ? FILTER_EMPTY[activeFilter]
      : { title: upcoming ? "No one reports this week" : "No one reported this week", message: upcoming ? "Nothing is scheduled for the next 7 days." : "No company reported in the last 7 days." };

  return (
    // The list starts below the status bar, so a heading that sticks never sits under the notch.
    <View style={[styles.screen, { paddingTop: insets.top }]}>
    <BrandRefreshView refresh={pull} topInset={0}>
    <AnimatedSectionList
      style={styles.list}
      sections={sections}
      keyExtractor={keyOf}
      renderItem={({ item, index, section }) => (
        <EarningsListRow
          event={item}
          index={(offsets.get(section.key) ?? 0) + index}
          enter={enter}
          today={today}
          // Under a day heading the row says the hour; under an hour heading only an hour the heading does not cover.
          when={day === WEEK ? hourLabel(item.hour) : item.hour === "dmh" ? hourLabel(item.hour) : null}
          reaction={reactions.get(item.company_id) ?? null}
          record={records.get(item.company_id) ?? null}
          bigMove={isBigMover(moves.get(item.company_id)) ? moves.get(item.company_id)! : null}
          insiders={insidersQuery.data ? insiders.get(item.company_id) ?? null : undefined}
          contextLoading={contextLoading}
          lead={index === 0 && (item.market_cap ?? 0) >= LEAD_MIN_CAP}
          onOpen={openEvent}
        />
      )}
      renderSectionHeader={({ section }) => (
        <View style={styles.groupHeader} accessible accessibilityRole="header" accessibilityLabel={`${section.title}${section.date ? `, ${section.date}` : ""}, ${section.count} ${section.count === 1 ? "report" : "reports"}`}>
          <View style={styles.groupTitle}>
            <AppText variant="story" numberOfLines={1} style={styles.groupTitleText}>{section.title}</AppText>
            {section.date ? <AppText variant="caption" numberOfLines={1} style={styles.groupDate}>{section.date}</AppText> : null}
          </View>
          <AppText variant="caption" tabular>{`${section.count} ${section.count === 1 ? "report" : "reports"}`}</AppText>
        </View>
      )}
      stickySectionHeadersEnabled
      ItemSeparatorComponent={RowDivider}
      contentContainerStyle={[styles.content, barSpace ? { paddingBottom: spacing.xxl + barSpace } : null]}
      scrollIndicatorInsets={barSpace ? { bottom: barSpace } : undefined}
      initialNumToRender={12}
      maxToRenderPerBatch={10}
      updateCellsBatchingPeriod={40}
      windowSize={9}
      {...pull.scroll}
      ListHeaderComponent={
        <View>
          <ScreenHeader
            title="Earnings"
            right={<HeaderActions />}
            aside={<IconButton icon="calendar-outline" size={22} label="Open the week as a calendar" onPress={() => setCalendarOpen(true)} testID="earnings-open-calendar" />}
            inset={false}
          />
          {/* The hero: the week at a glance, as one quiet row of logos and a count. */}
          {waitingForConnection(calendar) || (calendar.isError && !all.length) ? null : (
            <EarningsSummary events={events} upcoming={upcoming} loading={calendar.isPending} />
          )}
          {/* One row of controls: the week, its days, what to keep. */}
          <View style={styles.controls}>
            <EarningsControlRow
              views={VIEWS}
              view={view}
              onView={changeView}
              days={all.length ? days : []}
              day={day}
              onDay={pickDay}
              filters={all.length ? filters : []}
              filter={activeFilter}
              onFilter={changeFilter}
              none="all"
            />
          </View>
          {note ? (
            <AppText variant="caption" style={styles.note} testID="earnings-filter-note">{note}</AppText>
          ) : null}
          <Sheet
            visible={calendarOpen}
            onClose={() => setCalendarOpen(false)}
            testID="earnings-calendar-sheet"
            header={
              <View style={[styles.sheetHead, Platform.OS === "ios" && styles.sheetHeadNative]}>
                <AppText variant="title" accessibilityRole="header" style={styles.flex}>
                  {upcoming ? "This week" : "Just reported"}
                </AppText>
                <IconButton icon="close" label="Close the calendar" onPress={() => setCalendarOpen(false)} testID="earnings-close-calendar" />
              </View>
            }
          >
            <ScrollView style={styles.list} contentContainerStyle={[styles.sheet, { paddingBottom: insets.bottom + spacing.xxl }]}>
              {waitingForConnection(calendar) ? (
                <ErrorState message={OFFLINE_MESSAGE} onRetry={() => calendar.refetch()} />
              ) : calendar.isPending ? (
                <CalendarSkeleton />
              ) : calendar.isError && !all.length ? (
                <ErrorState message={errorMessage(calendar.error)} onRetry={() => calendar.refetch()} />
              ) : filtered.some((s) => s.data.length) ? (
                <EarningsCalendar
                  days={filtered.filter((s) => s.data.length)}
                  view={view}
                  today={today}
                  heading={(d) => dayHeading(d, today, tomorrow, yesterday)}
                  onOpen={(e) => {
                    setCalendarOpen(false);
                    navigation.navigate("CompanyDetail", { companyId: e.company_id, ticker: e.ticker });
                  }}
                />
              ) : (
                <EmptyState label={activeFilter !== "all" ? "No match" : "Nothing yet"} title={empty.title} message={empty.message} />
              )}
            </ScrollView>
          </Sheet>
        </View>
      }
      ListEmptyComponent={
        waitingForConnection(calendar) ? (
          <ErrorState message={OFFLINE_MESSAGE} onRetry={() => calendar.refetch()} />
        ) : calendar.isPending ? (
          <EarningsListSkeleton />
        ) : calendar.isError ? (
          <ErrorState message={errorMessage(calendar.error)} onRetry={() => calendar.refetch()} />
        ) : (
          <EmptyState
            label={activeFilter !== "all" ? "No match" : "Nothing yet"}
            title={activeFilter !== "all" && day !== WEEK && dayCount(day) === 0 ? `No match ${inPhrase(day, today)}` : empty.title}
            message={empty.message}
            actionLabel={activeFilter !== "all" ? "Show every company" : undefined}
            onAction={activeFilter !== "all" ? () => changeFilter("all") : undefined}
          />
        )
      }
    />
    </BrandRefreshView>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { backgroundColor: colors.background },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },

  controls: { marginTop: spacing.md },
  note: { paddingHorizontal: gutter, marginTop: spacing.sm },
  flex: { flex: 1 },
  sheet: { flexGrow: 1 },
  sheetHead: { flexDirection: "row", alignItems: "center", paddingLeft: gutter, paddingRight: gutter - 10 },
  sheetHeadNative: { paddingTop: spacing.lg },
  // A group opens with its name in the serif, clear of the rows under it; the count in the quiet caption at the right.
  groupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: spacing.md,
    paddingHorizontal: gutter,
    paddingTop: blockGap + spacing.sm,
    paddingBottom: spacing.sm,
    backgroundColor: colors.background,
  },
  groupTitle: { flexDirection: "row", alignItems: "baseline", gap: 10, flexShrink: 1, minWidth: 0 },
  groupTitleText: { flexShrink: 0 },
  groupDate: { flexShrink: 1 },
}));
