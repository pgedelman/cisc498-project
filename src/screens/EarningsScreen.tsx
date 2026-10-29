import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { EarningsRow } from "../components/EarningsRow";
import { HeaderActions } from "../components/HeaderActions";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState, LoadingView } from "../components/StateViews";
import { Divider, ScreenHeader } from "../components/ui";
import { useEarningsCalendar } from "../hooks/useEarnings";
import { type CalendarView, dayHeading, localDay, prepareCalendar } from "../lib/earnings";
import { errorMessage } from "../lib/errors";
import { colors, fonts, gutter, radius, spacing } from "../theme";

/** Who reports this week (and whether insiders bought first), and how the latest results landed. */
export function EarningsScreen() {
  const navigation = useNavigation();
  const [view, setView] = useState<CalendarView>("upcoming");
  const [insidersOnly, setInsidersOnly] = useState(false);
  const calendar = useEarningsCalendar(view === "upcoming" ? 0 : -7, view === "upcoming" ? 7 : 0);
  const today = localDay(0);
  const tomorrow = localDay(1);
  const yesterday = localDay(-1);
  const sections = useMemo(
    () => prepareCalendar(calendar.data ?? [], view, insidersOnly),
    [calendar.data, view, insidersOnly],
  );

  return (
    <SectionList
      style={styles.list}
      sections={sections}
      keyExtractor={(e) => `${e.company_id}-${e.fiscal_year}-${e.fiscal_quarter}`}
      renderItem={({ item }) => (
        <EarningsRow
          event={item}
          onPress={() => navigation.navigate("CompanyDetail", { companyId: item.company_id, ticker: item.ticker })}
        />
      )}
      renderSectionHeader={({ section }) => (
        <View style={styles.dayHeader}>
          <AppText variant="subheading">{dayHeading(section.day, today, tomorrow, yesterday)}</AppText>
          <AppText variant="caption">{section.data.length} companies</AppText>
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
          <ScreenHeader title="Earnings" subtitle="Who reports next, and what insiders did before." right={<HeaderActions />} />
          <View style={styles.controls}>
            <SegmentedControl
              variant="tabs"
              options={[
                { value: "upcoming", label: "This week" },
                { value: "reported", label: "Just reported" },
              ]}
              value={view}
              onChange={setView}
            />
          </View>
          <Pressable
            onPress={() => setInsidersOnly((v) => !v)}
            style={[styles.chip, insidersOnly && styles.chipOn]}
            accessibilityRole="switch"
            accessibilityState={{ checked: insidersOnly }}
            accessibilityLabel="Only companies where insiders bought in the 30 days before"
            testID="earnings-insiders-only"
          >
            <Ionicons
              name={insidersOnly ? "checkmark-circle" : "ellipse-outline"}
              size={16}
              color={insidersOnly ? colors.onPrimary : colors.textMuted}
            />
            <AppText style={[styles.chipText, insidersOnly && styles.chipTextOn]}>Insiders bought before</AppText>
          </Pressable>
          <Divider />
        </View>
      }
      ListEmptyComponent={
        calendar.isPending ? (
          <LoadingView label="Loading the earnings calendar..." />
        ) : calendar.isError ? (
          <ErrorState message={errorMessage(calendar.error)} onRetry={() => calendar.refetch()} />
        ) : (
          <EmptyState
            icon="calendar-outline"
            title={insidersOnly ? "No insider buying before these reports" : "Nothing on the calendar"}
            message={
              view === "upcoming"
                ? "No tracked company reports in the next 7 days."
                : "No tracked company reported in the last 7 days."
            }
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
    minHeight: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textMuted },
  chipTextOn: { color: colors.onPrimary },
});
