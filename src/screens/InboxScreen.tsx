import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { AppText, MetaLine } from "../components/AppText";
import { InfoButton } from "../components/InfoButton";
import { useHeaderSpace } from "../components/Frosted";
import { Button } from "../components/Button";
import { InboxExample } from "../components/Examples";
import { NotableTag } from "../components/Notable";
import { EmptyState, ErrorState } from "../components/StateViews";
import { RowPressable } from "../components/Touchable";
import { RowDivider, SkeletonRows, TickerAvatar, useBottomSpace } from "../components/ui";
import { useBound } from "../hooks/useBound";
import { useInbox } from "../hooks/useInbox";
import { useNow } from "../hooks/useNow";
import { dayHeading, dayOf, recentAgo } from "../lib/dates";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { INBOX_DAYS, type InboxItem, type InboxSeen, isUnread, seenNow } from "../lib/inbox";
import { useAuthStore } from "../store/authStore";
import { useInboxStore } from "../store/inboxStore";
import { avatarGap, avatarSize, colors, gutter, rowPad, spacing, themed } from "../theme";

type Row = { type: "day"; key: string; day: string } | { type: "item"; key: string; item: InboxItem };

const KIND_LABEL: Record<InboxItem["kind"], string> = {
  buy: "Insider buy",
  sell: "Insider sale",
  cluster: "Cluster buy",
  congress: "Congress",
  earnings: "Results",
  report: "Filing report",
  stake: "5% stake",
};

/** One event, memoised with its tap bound here. */
const InboxRow = memo(function InboxRow({ item, unread, now, onOpen }: { item: InboxItem; unread: boolean; now: number; onOpen: (item: InboxItem) => void }) {
  const press = useBound(item, onOpen);
  const when = item.dayOnly ? null : recentAgo(new Date(item.at).toISOString(), now);
  return (
    <RowPressable
      style={styles.row}
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "New. " : ""}${item.text}. ${KIND_LABEL[item.kind]}${when ? `, ${when}` : ""}.${item.rare ? ` ${item.rare.reason}.` : ""}`}
      testID={`inbox-item-${item.kind}`}
    >
      {unread ? <View style={styles.dot} testID="inbox-unread" /> : null}
      <TickerAvatar ticker={item.ticker} logoUrl={item.logoUrl} />
      <View style={styles.text}>
        {item.rare ? <NotableTag notable={item.rare} /> : null}
        <AppText variant={unread ? "bodyStrong" : "body"} numberOfLines={3}>{item.text}</AppText>
        {/* What kind of event in plain words (the words say buy or sell; colour is kept for numbers); the ticker in the mono face; when. */}
        <MetaLine parts={[KIND_LABEL[item.kind], { text: item.ticker, mono: true }, when]} />
      </View>
    </RowPressable>
  );
});

const keyOf = (row: Row) => row.key;

/**
 * The inbox: notable events at the companies on the watchlist (open-market
 * insider buys and large sales, cluster buys, Congress trades, results, filing
 * reports and 5% stakes), newest first under day labels. A dot marks what is
 * new since it was last opened; opening it marks everything seen.
 */
export function InboxScreen() {
  // On an iPhone the header is frosted and the page starts under it: what does not scroll starts below it.
  const headerSpace = useHeaderSpace();
  const navigation = useNavigation();
  const inbox = useInbox();
  const { items, query, watchlist, owner } = inbox;
  const signedIn = !!useAuthStore((s) => s.user?.id);
  const markSeen = useInboxStore((s) => s.markSeen);
  const now = useNow();
  const bottom = useBottomSpace();
  const today = dayOf(now);

  // What was new when the screen opened stays marked for this visit; storage moves on at once (the bell clears).
  const [shown, setShown] = useState<InboxSeen | null | undefined>(undefined);
  const latest = useRef({ items, seen: inbox.seen });
  latest.current = { items, seen: inbox.seen };
  useFocusEffect(
    useCallback(() => {
      setShown(latest.current.seen ?? null);
      return () => {
        if (latest.current.items.length > 0) markSeen(owner, seenNow(latest.current.items));
      };
    }, [markSeen, owner]),
  );
  // Once the items are in, they count as seen (the bell on the tab underneath clears).
  const marked = useRef(false);
  useEffect(() => {
    if (marked.current || items.length === 0 || shown === undefined) return;
    marked.current = true;
    markSeen(owner, seenNow(items));
  }, [items, shown, markSeen, owner]);
  const baseline = shown === undefined ? inbox.seen ?? null : shown;

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    let day = "";
    for (const item of items) {
      if (item.day !== day) {
        day = item.day;
        out.push({ type: "day", key: `day:${day}`, day });
      }
      out.push({ type: "item", key: item.id, item });
    }
    return out;
  }, [items]);

  const open = useCallback(
    (item: InboxItem) => {
      const t = item.target;
      if (t.screen === "company") navigation.navigate("CompanyDetail", { companyId: t.companyId, ticker: t.ticker, highlightAccession: t.highlightAccession, highlight: t.highlight });
      else if (t.screen === "member") navigation.navigate("CongressMember", { memberId: t.memberId });
      else if (t.screen === "report") navigation.navigate("FilingReport", { reportId: t.reportId, ticker: t.ticker });
      else navigation.navigate("Stake", { stakeId: t.stakeId });
    },
    [navigation],
  );

  const renderItem = useCallback(
    ({ item: row }: { item: Row }) =>
      row.type === "day" ? (
        <AppText variant="tag" style={styles.day} accessibilityRole="header">{dayHeading(row.day, today)}</AppText>
      ) : (
        <InboxRow item={row.item} unread={isUnread(row.item, baseline)} now={now} onOpen={open} />
      ),
    [today, baseline, now, open],
  );

  const watching = inbox.companies.length;
  const header = (
    <View style={styles.header}>
      {/* One quiet line: whose news and how far back; what the Inbox holds is in the info sheet. */}
      <View style={styles.introRow}>
        <AppText variant="caption" style={styles.intro} testID="inbox-intro">
          {watching > 0 ? `${watching === 1 ? "1 company" : `${watching} companies`} you watch · last ${INBOX_DAYS} days` : `Companies you watch · last ${INBOX_DAYS} days`}
        </AppText>
        <InfoButton
          title="Inbox"
          lines={[
            `Notable insider trades, Congress trades, results, filing reports and 5% stakes at the companies you watch, from the last ${INBOX_DAYS} days.`,
            ...(signedIn ? ["What counts follows your alert settings."] : []),
          ]}
        />
      </View>
      {signedIn ? (
        <AppText variant="caption" color={colors.accent} onPress={() => navigation.navigate("Alerts")} accessibilityRole="link" style={styles.settings} suppressHighlighting>
          Alert settings
        </AppText>
      ) : null}
    </View>
  );

  return (
    <FlatList
      contentInsetAdjustmentBehavior="automatic"
      style={styles.list}
      data={rows}
      keyExtractor={keyOf}
      renderItem={renderItem}
      ItemSeparatorComponent={Separator}
      contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
      ListHeaderComponent={header}
      ListEmptyComponent={
        watchlist.isPending && !watchlist.isPaused ? (
          <SkeletonRows rows={5} />
        ) : watching === 0 ? (
          // Show what it will hold, faded and labelled, then the one way to fill it.
          <View testID="inbox-empty">
            <InboxExample />
            <View style={styles.emptyText}>
              <AppText variant="story" accessibilityRole="header">Watch a company and its news lands here.</AppText>
              <AppText variant="caption" style={styles.emptyBody}>
                Insider buys, large sales, Congress trades, results and 5% stakes at the companies on your watchlist, from the last {INBOX_DAYS} days.
              </AppText>
              <Button title="Open the Watchlist" onPress={() => navigation.navigate("MainTabs", { screen: "Watchlist" })} style={styles.emptyAction} testID="inbox-empty-watchlist" />
            </View>
          </View>
        ) : waitingForConnection(query) ? (
          <ErrorState message={OFFLINE_MESSAGE} onRetry={() => query.refetch()} />
        ) : query.isPending ? (
          <SkeletonRows rows={5} />
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : (
          <EmptyState title="Nothing notable lately" message={`No insider buys, large sales, Congress trades, results or 5% stakes at the companies you watch in the last ${INBOX_DAYS} days.`} />
        )
      }
      initialNumToRender={12}
      maxToRenderPerBatch={10}
      windowSize={9}
    />
  );
}

/** Day labels carry no hairline; rows are divided from where the text starts. */
function Separator({ leadingItem }: { leadingItem?: Row }) {
  return leadingItem?.type === "day" ? null : <RowDivider />;
}

const styles = themed(() => StyleSheet.create({
  list: { backgroundColor: colors.background },
  content: { flexGrow: 1 },
  header: { paddingHorizontal: gutter, paddingTop: spacing.xs },
  introRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, minHeight: 44 },
  intro: { flexShrink: 1 },
  settings: { alignSelf: "flex-start", minHeight: 44, paddingTop: spacing.xs },
  day: { paddingHorizontal: gutter, paddingTop: spacing.xl, paddingBottom: spacing.sm },
  row: { flexDirection: "row", alignItems: "flex-start", paddingVertical: rowPad, minHeight: 70, gap: avatarGap, paddingHorizontal: gutter },
  // In the gutter, level with the logo's middle.
  dot: { position: "absolute", left: (gutter - 8) / 2, top: rowPad + avatarSize / 2 - 4, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  text: { flex: 1, gap: 4 },
  emptyText: { paddingHorizontal: gutter, paddingTop: spacing.md, gap: spacing.sm },
  emptyBody: { lineHeight: 20 },
  emptyAction: { marginTop: spacing.md },
}));
