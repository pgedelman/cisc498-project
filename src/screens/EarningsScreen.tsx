import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { memo, useCallback, useMemo, useState } from "react";
import { Platform, ScrollView, SectionList, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../components/AppText";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { calendarSentence, EarningsCalendar } from "../components/EarningsCalendar";
import { DayLogos, EarningsLead } from "../components/EarningsLead";
import { EarningsRow } from "../components/EarningsRow";
import { HeaderActions } from "../components/HeaderActions";
import { type Entrance, Rise, useEntrance } from "../components/Rise";
import { SegmentedControl } from "../components/SegmentedControl";
import { Sheet } from "../components/Sheet";
import { EmptyState, ErrorState } from "../components/StateViews";
import { Touchable } from "../components/Touchable";
import { CalendarSkeleton, DayStripSkeleton, EarningsListSkeleton } from "../components/Skeletons";
import { IconButton, RowDivider, ScreenHeader } from "../components/ui";
import { useBound } from "../hooks/useBound";
import { useEarningsCalendar } from "../hooks/useEarnings";
import { useSparklines } from "../hooks/usePrices";
import { awaitingResults, type CalendarView, dayHeading, type EarningsEvent, localDay, prepareCalendar } from "../lib/earnings";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { earningsMove } from "../lib/prices";
import { card, colors, fonts, gutter, radius, spacing, themed } from "../theme";

const weekday = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return { short: new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short" }), date: d };
};

/**
 * Who reports this week (and whether insiders bought first), and how the
 * latest results landed: a strip of days, then every company as a row. The
 * Calendar button opens the same week as a full-screen wall of logos.
 */
/** One company in the list, memoised with its tap bound here. */
const EarningsListRow = memo(function EarningsListRow({
  event,
  index,
  enter,
  today,
  move,
  onOpen,
}: {
  event: EarningsEvent;
  index: number;
  enter: Entrance;
  today: string;
  move: number | null | undefined;
  onOpen: (event: EarningsEvent) => void;
}) {
  const press = useBound(event, onOpen)!;
  return (
    <Rise enter={enter} index={index}>
      <EarningsRow event={event} today={today} move={move} onPress={press} />
    </Rise>
  );
});

const keyOf = (e: EarningsEvent) => `${e.company_id}-${e.fiscal_year}-${e.fiscal_quarter}`;

const AnimatedSectionList = Animated.createAnimatedComponent(SectionList<EarningsEvent, { day: string; data: EarningsEvent[] }>);

export function EarningsScreen() {
  const navigation = useNavigation();
  const [view, setView] = useState<CalendarView>("upcoming");
  const [insidersOnly, setInsidersOnly] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const calendar = useEarningsCalendar(view === "upcoming" ? 0 : -7, view === "upcoming" ? 7 : 0);
  const today = localDay(0);
  const tomorrow = localDay(1);
  const yesterday = localDay(-1);
  const all = useMemo(() => prepareCalendar(calendar.data ?? [], view, insidersOnly, today), [calendar.data, view, insidersOnly, today]);
  const sections = day ? all.filter((s) => s.day === day) : all;
  const sentence = calendarSentence(all, view);
  // Next-session moves for the biggest reported companies (sparklines are capped at 200).
  const reportedIds = view === "reported" ? sections.flatMap((s) => s.data.map((e) => e.company_id)).slice(0, 200) : [];
  const sparks = useSparklines(reportedIds, 15);

  const enter = useEntrance("earnings", !calendar.isPending);
  // A row's place in the whole list (sections count on), for the order rows rise in.
  const offsets = useMemo(() => {
    const map = new Map<string, number>();
    let n = 0;
    for (const s of sections) {
      map.set(s.day, n);
      n += s.data.length;
    }
    return map;
  }, [sections]);

  // "Just reported": how many of the week's results have reached the database.
  const reportedRows = view === "reported" ? all.flatMap((s) => s.data) : [];
  const awaiting = reportedRows.filter((e) => awaitingResults(e, today)).length;

  const changeView = (v: CalendarView) => {
    setView(v);
    setDay(null);
  };

  const pull = useBrandRefresh(calendar.isRefetching, () => calendar.refetch());
  const openEvent = useCallback(
    (e: EarningsEvent) => navigation.navigate("CompanyDetail", { companyId: e.company_id, ticker: e.ticker }),
    [navigation],
  );

  return (
    // The list starts below the status bar, so a day heading that sticks never sits under the notch.
    <View style={[styles.screen, { paddingTop: insets.top }]}>
    <BrandRefreshView refresh={pull} topInset={0}>
    <AnimatedSectionList
      style={styles.list}
      sections={sections}
      keyExtractor={keyOf}
      renderItem={({ item, index, section }) => (
        <EarningsListRow
          event={item}
          index={(offsets.get(section.day) ?? 0) + index}
          enter={enter}
          today={today}
          move={view === "reported" ? earningsMove(sparks.data?.[item.company_id], item.report_date, item.hour) : undefined}
          onOpen={openEvent}
        />
      )}
      renderSectionHeader={({ section }) => (
        <View style={styles.dayHeader}>
          <AppText variant="eyebrow" accessibilityRole="header">{dayHeading(section.day, today, tomorrow, yesterday)}</AppText>
          <AppText variant="eyebrow" tabular>{`${section.data.length} ${section.data.length === 1 ? "report" : "reports"}`}</AppText>
        </View>
      )}
      stickySectionHeadersEnabled
      ItemSeparatorComponent={RowDivider}
      contentContainerStyle={styles.content}
      initialNumToRender={12}
      maxToRenderPerBatch={10}
      updateCellsBatchingPeriod={40}
      windowSize={9}
      {...pull.scroll}
      ListHeaderComponent={
        <View>
          <ScreenHeader title="Earnings" right={<HeaderActions />} inset={false} />
          <View style={styles.controls}>
            <SegmentedControl
              variant="tabs"
              options={[
                { value: "upcoming", label: "This week" },
                { value: "reported", label: "Just reported" },
              ]}
              value={view}
              onChange={changeView}
            />
            <Touchable
              onPress={() => setCalendarOpen(true)}
              haptic="tick"
              scale={0.95}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              style={styles.open}
              accessibilityRole="button"
              accessibilityLabel="Open the earnings calendar"
              testID="earnings-open-calendar"
            >
              <Ionicons name="grid-outline" size={15} color={colors.onPrimary} />
              <AppText style={styles.openText}>Calendar</AppText>
            </Touchable>
          </View>
          <EarningsLead
            days={all}
            view={view}
            today={today}
            onOpen={openEvent}
          />
          {calendar.isPending && !calendar.isPaused ? <DayStripSkeleton /> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {all.map((s) => {
              const w = weekday(s.day);
              const selected = day === s.day;
              return (
                <Touchable
                  key={s.day}
                  onPress={() => setDay(selected ? null : s.day)}
                  haptic="tick"
                  scale={0.95}
                  style={[styles.dayCard, selected && styles.dayCardOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${dayHeading(s.day, today, tomorrow, yesterday)}: ${s.data.length} companies`}
                >
                  <AppText style={[styles.dayName, s.day === today && styles.dayToday, selected && styles.dayNameOn]}>
                    {s.day === today ? "Today" : w.short}
                  </AppText>
                  <AppText style={[styles.dayNumber, selected && styles.onPrimary]}>{w.date}</AppText>
                  <AppText style={[styles.dayCount, selected && styles.dayNameOn]}>
                    {s.data.length} {s.data.length === 1 ? "report" : "reports"}
                  </AppText>
                  <DayLogos events={s.data} ring={selected ? colors.primary : colors.surface} />
                </Touchable>
              );
            })}
          </ScrollView>
          <Touchable
            onPress={() => setInsidersOnly((v) => !v)}
            haptic="tick"
            scale={0.95}
            hitSlop={{ top: 6, bottom: 6 }}
            style={[styles.chip, insidersOnly && styles.chipOn]}
            accessibilityRole="switch"
            accessibilityState={{ checked: insidersOnly }}
            accessibilityLabel="Only companies where insiders bought in the 30 days before"
            testID="earnings-insiders-only"
          >
            <View style={[styles.chipDot, insidersOnly && styles.chipDotOn]} />
            <AppText style={[styles.chipText, insidersOnly && styles.onPrimary]}>Insiders bought before</AppText>
          </Touchable>
          {awaiting > 0 ? (
            <AppText variant="eyebrow" style={styles.resultsNote} testID="earnings-results-note">
              {awaiting === reportedRows.length
                ? `Results pending for all ${reportedRows.length}`
                : `Results in for ${reportedRows.length - awaiting} of ${reportedRows.length}`}
            </AppText>
          ) : null}
          <Sheet
            visible={calendarOpen}
            onClose={() => setCalendarOpen(false)}
            testID="earnings-calendar-sheet"
            header={
              <View style={[styles.sheetHead, Platform.OS === "ios" && styles.sheetHeadNative]}>
                <AppText variant="title" accessibilityRole="header" style={styles.flex}>
                  {view === "upcoming" ? "This week" : "Just reported"}
                </AppText>
                <IconButton icon="close" label="Close the calendar" onPress={() => setCalendarOpen(false)} testID="earnings-close-calendar" />
              </View>
            }
          >
            <ScrollView style={styles.list} contentContainerStyle={[styles.sheet, { paddingBottom: insets.bottom + spacing.xxl }]}>
              {sentence ? <AppText variant="story" style={styles.sentence}>{sentence}</AppText> : null}
              {waitingForConnection(calendar) ? (
                <ErrorState message={OFFLINE_MESSAGE} onRetry={() => calendar.refetch()} />
              ) : calendar.isPending ? (
                <CalendarSkeleton />
              ) : calendar.isError && !all.length ? (
                <ErrorState message={errorMessage(calendar.error)} onRetry={() => calendar.refetch()} />
              ) : all.length ? (
                <EarningsCalendar
                  days={all}
                  view={view}
                  today={today}
                  heading={(d) => dayHeading(d, today, tomorrow, yesterday)}
                  onOpen={(e) => {
                    setCalendarOpen(false);
                    navigation.navigate("CompanyDetail", { companyId: e.company_id, ticker: e.ticker });
                  }}
                />
              ) : (
                <EmptyState
                  label={insidersOnly ? "No match" : "Nothing yet"}
                  title={insidersOnly ? "No insider bought before these reports" : view === "upcoming" ? "No one reports this week" : "No one reported this week"}
                  message={insidersOnly ? "Turn the filter off to see every company." : view === "upcoming" ? "Nothing is scheduled for the next 7 days." : "No company reported in the last 7 days."}
                />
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
            label={insidersOnly ? "No match" : "Nothing yet"}
            title={insidersOnly ? "No insider bought before these reports" : view === "upcoming" ? "No one reports this week" : "No one reported this week"}
            message={insidersOnly ? "Turn the filter off to see every company." : view === "upcoming" ? "Nothing is scheduled for the next 7 days." : "No company reported in the last 7 days."}
            actionLabel={insidersOnly ? "Show every company" : undefined}
            onAction={insidersOnly ? () => setInsidersOnly(false) : undefined}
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
  controls: { paddingHorizontal: gutter, marginTop: spacing.xs, flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  open: { flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 13, borderRadius: radius.pill, backgroundColor: colors.primary },
  openText: { ...fonts.medium, fontSize: 13.5, color: colors.onPrimary },
  flex: { flex: 1 },
  sheet: { flexGrow: 1 },
  sheetHead: { flexDirection: "row", alignItems: "center", paddingLeft: gutter, paddingRight: gutter - 10 },
  sheetHeadNative: { paddingTop: spacing.lg },
  sentence: { paddingHorizontal: gutter, marginTop: spacing.sm },
  strip: { gap: card.gap, paddingHorizontal: gutter, paddingTop: spacing.xl },
  dayCard: {
    minWidth: 96,
    padding: card.inset.padding,
    borderRadius: card.inset.radius,
    backgroundColor: colors.surface,
    gap: 2,
  },
  dayCardOn: { backgroundColor: colors.primary },
  dayName: { ...fonts.regular, fontSize: 13, lineHeight: 17, color: colors.textMuted },
  dayToday: { ...fonts.medium, color: colors.text },
  dayNameOn: { color: colors.onPrimary, opacity: 0.7 },
  dayNumber: { ...fonts.medium, fontSize: 22, lineHeight: 28, letterSpacing: -0.5, color: colors.text },
  dayCount: { ...fonts.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  onPrimary: { color: colors.onPrimary },
  dayHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    paddingHorizontal: gutter,
    paddingTop: spacing.xl,
    paddingBottom: spacing.sm,
    backgroundColor: colors.background,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: spacing.sm,
    marginHorizontal: gutter,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: 16,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primary },
  resultsNote: { paddingHorizontal: gutter, paddingTop: spacing.xs },
  chipDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: colors.buy },
  chipDotOn: { backgroundColor: colors.onPrimary },
  chipText: { ...fonts.medium, fontSize: 14, color: colors.text },
}));
