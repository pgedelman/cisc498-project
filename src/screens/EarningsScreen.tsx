import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { EarningsRow } from "../components/EarningsRow";
import { HeaderActions } from "../components/HeaderActions";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState } from "../components/StateViews";
import { Divider, ScreenHeader, SkeletonRows, TickerAvatar } from "../components/ui";
import { useEarningsCalendar } from "../hooks/useEarnings";
import { useSparklines } from "../hooks/usePrices";
import { type CalendarView, dayHeading, localDay, prepareCalendar } from "../lib/earnings";
import { errorMessage } from "../lib/errors";
import { earningsMove } from "../lib/prices";
import { colors, display, fonts, gutter, radius, spacing } from "../theme";

const weekday = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return { short: new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short" }), date: d };
};

/** Who reports this week (and whether insiders bought first), and how the latest results landed. */
export function EarningsScreen() {
  const navigation = useNavigation();
  const [view, setView] = useState<CalendarView>("upcoming");
  const [insidersOnly, setInsidersOnly] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const calendar = useEarningsCalendar(view === "upcoming" ? 0 : -7, view === "upcoming" ? 7 : 0);
  const today = localDay(0);
  const tomorrow = localDay(1);
  const yesterday = localDay(-1);
  const all = useMemo(() => prepareCalendar(calendar.data ?? [], view, insidersOnly), [calendar.data, view, insidersOnly]);
  const sections = day ? all.filter((s) => s.day === day) : all;
  // Next-session moves for the biggest reported companies (sparklines are capped at 200).
  const reportedIds = view === "reported" ? sections.flatMap((s) => s.data.map((e) => e.company_id)).slice(0, 200) : [];
  const sparks = useSparklines(reportedIds, 15);

  const changeView = (v: CalendarView) => {
    setView(v);
    setDay(null);
  };

  return (
    <SectionList
      style={styles.list}
      sections={sections}
      keyExtractor={(e) => `${e.company_id}-${e.fiscal_year}-${e.fiscal_quarter}`}
      renderItem={({ item }) => (
        <EarningsRow
          event={item}
          move={view === "reported" ? earningsMove(sparks.data?.[item.company_id], item.report_date, item.hour) : undefined}
          onPress={() => navigation.navigate("CompanyDetail", { companyId: item.company_id, ticker: item.ticker })}
        />
      )}
      renderSectionHeader={({ section }) => (
        <View style={styles.dayHeader}>
          <AppText variant="subheading">{dayHeading(section.day, today, tomorrow, yesterday)}</AppText>
          <AppText variant="caption">{section.data.length}</AppText>
        </View>
      )}
      stickySectionHeadersEnabled
      ItemSeparatorComponent={RowDivider}
      contentContainerStyle={styles.content}
      initialNumToRender={15}
      windowSize={9}
      refreshControl={
        <RefreshControl refreshing={calendar.isRefetching} onRefresh={() => calendar.refetch()} tintColor={colors.textMuted} />
      }
      ListHeaderComponent={
        <View>
          <ScreenHeader title="Earnings" right={<HeaderActions />} />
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
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {all.map((s) => {
              const w = weekday(s.day);
              const selected = day === s.day;
              return (
                <Pressable
                  key={s.day}
                  onPress={() => setDay(selected ? null : s.day)}
                  style={[styles.dayCard, selected && styles.dayCardOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${dayHeading(s.day, today, tomorrow, yesterday)}: ${s.data.length} companies`}
                >
                  <AppText style={[styles.dayName, selected && styles.dayNameOn]}>{s.day === today ? "Today" : w.short}</AppText>
                  <AppText style={[styles.dayNumber, selected && styles.onPrimary]}>{w.date}</AppText>
                  <View style={styles.logos}>
                    {s.data.slice(0, 3).map((e, i) => (
                      <View key={e.company_id} style={[styles.logoWrap, i > 0 && styles.logoOverlap]}>
                        <TickerAvatar ticker={e.ticker} logoUrl={e.logo_url} size={20} />
                      </View>
                    ))}
                  </View>
                  <AppText style={[styles.dayCount, selected && styles.dayNameOn]}>{s.data.length}</AppText>
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable
            onPress={() => setInsidersOnly((v) => !v)}
            style={[styles.chip, insidersOnly && styles.chipOn]}
            accessibilityRole="switch"
            accessibilityState={{ checked: insidersOnly }}
            accessibilityLabel="Only companies where insiders bought in the 30 days before"
            testID="earnings-insiders-only"
          >
            <Ionicons name="person" size={13} color={insidersOnly ? colors.onPrimary : colors.buy} />
            <AppText style={[styles.chipText, insidersOnly && styles.onPrimary]}>Insiders bought before</AppText>
          </Pressable>
          <Divider />
        </View>
      }
      ListEmptyComponent={
        calendar.isPending ? (
          <SkeletonRows />
        ) : calendar.isError ? (
          <ErrorState message={errorMessage(calendar.error)} onRetry={() => calendar.refetch()} />
        ) : (
          <EmptyState
            icon="calendar-outline"
            title={insidersOnly ? "No insider buying before these reports" : "Nothing on the calendar"}
            message={view === "upcoming" ? "No company reports in the next 7 days." : "No company reported in the last 7 days."}
          />
        )
      }
    />
  );
}

function RowDivider() {
  return <Divider inset={gutter + 40 + spacing.md} />;
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.background },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },
  controls: { paddingHorizontal: gutter },
  strip: { gap: spacing.sm, paddingHorizontal: gutter, paddingTop: spacing.md },
  dayCard: {
    width: 74,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    gap: 4,
  },
  dayCardOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayName: { ...fonts.medium, fontSize: 12, color: colors.textMuted },
  dayNameOn: { color: "rgba(7,11,20,0.62)" },
  dayNumber: { ...display.heavy, fontSize: 20, color: colors.text },
  dayCount: { ...fonts.semibold, fontSize: 11, color: colors.textMuted },
  onPrimary: { color: colors.onPrimary },
  logos: { flexDirection: "row", height: 22, alignItems: "center" },
  logoWrap: { borderRadius: 11, borderWidth: 1, borderColor: colors.surface },
  logoOverlap: { marginLeft: -7 },
  dayHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    paddingHorizontal: gutter,
    paddingVertical: spacing.sm,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    marginHorizontal: gutter,
    marginVertical: spacing.md,
    paddingHorizontal: spacing.md,
    minHeight: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...fonts.semibold, fontSize: 13, color: colors.text },
});
