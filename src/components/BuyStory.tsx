import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, type ScrollViewInstance, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BigBuy } from "../lib/api";
import { formatCompactCurrency, formatPrice, formatShares, formatShortDay, prettifyName, timeAgo } from "../lib/format";
import { changeSince, indexOnOrAfter, type Sparkline as SparkData } from "../lib/prices";
import { tradeShareCard } from "../lib/shareCard";
import { describeTrade, shortRole } from "../lib/signal";
import { colors, fonts, gutter, spacing, themed, typeScale } from "../theme";
import { AppText, HERO } from "./AppText";
import { Button } from "./Button";
import { Sparkline } from "./Charts";
import { TickingNumber } from "./TickingNumber";
import { HeroSourceContext } from "./HeroFlight";
import { ShareCardSheet } from "./ShareCardSheet";
import { Touchable } from "./Touchable";
import { StoryTradeNote } from "./TradeNote";
import { changeLabel, IconButton, TickerAvatar } from "./ui";

type BuyStoryProps = Parameters<typeof StoryScreen>[0];

/**
 * One insider buy as a full-screen story: the amount, who bought, the stock's
 * three months with the buy marked, what it did since, and the trade's
 * details. Swipe sideways for the next one; share it or open the company.
 *
 * Built when first opened, then kept: closed, it would still lay out every
 * story each time Today redraws (the minute, a quote).
 */
export function BuyStory(props: BuyStoryProps) {
  const opened = useRef(false);
  if (props.visible) opened.current = true;
  return opened.current ? <StoryScreen {...props} /> : null;
}

function StoryScreen({
  items,
  sparks,
  startIndex,
  visible,
  now,
  onClose,
  onOpenCompany,
  onOpenInsider,
}: {
  items: BigBuy[];
  sparks?: Record<string, SparkData>;
  startIndex: number;
  visible: boolean;
  now: number;
  onClose: () => void;
  onOpenCompany: (item: BigBuy) => void;
  /** Makes the buyer's name a link to their profile. */
  onOpenInsider?: (item: BigBuy) => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scroller = useRef<ScrollViewInstance>(null);
  const [page, setPage] = useState(startIndex);
  // A little shorter than a third of the screen, so the note under it fits on a small phone.
  const chartH = Math.max(150, Math.min(260, height * 0.22));

  useEffect(() => {
    if (!visible) return;
    setPage(startIndex);
    const t = setTimeout(() => scroller.current?.scrollTo({ x: startIndex * width, animated: false }), 0);
    return () => clearTimeout(t);
  }, [visible, startIndex, width]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== page) setPage(next);
  };

  const current = items[page];
  // The card (and the text beside it) for the buy on screen.
  const [sharing, setSharing] = useState(false);
  const shareSpec = useMemo(
    () => (current?.company ? tradeShareCard(current, current.company, sparks?.[current.company_id], now) : null),
    [current, sparks, now],
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      {/* A separate window over the app: logos here do not take part in the flight to a company page. */}
      <HeroSourceContext.Provider value={false}>
      <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom + spacing.lg }]}>
        <View style={styles.bar}>
          <IconButton icon="close" label="Close" onPress={onClose} size={28} />
          <View style={styles.progress} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {items.map((item, i) => (
              <View key={item.id} style={[styles.tick, i === page && styles.tickOn]} />
            ))}
          </View>
          <IconButton icon="share-outline" label="Share this trade" onPress={() => setSharing(true)} testID="story-share" />
        </View>
        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={32}
          style={styles.flex}
        >
          {items.map((item, i) => {
            const role = shortRole(item.owner_title);
            const owner = prettifyName(item.reporting_owner_name);
            const line = sparks?.[item.company_id];
            const near = Math.abs(i - page) <= 1;
            const markerAt = line ? indexOnOrAfter(line.days, item.transaction_date) : -1;
            const since = changeSince(line, item.transaction_date);
            const story = describeTrade(item);
            const facts = [
              ["Bought", formatShortDay(item.transaction_date)],
              item.shares > 0 ? ["Shares", `${formatShares(item.shares)}${item.price_per_share > 0 ? ` at ${formatPrice(item.price_per_share)}` : ""}`] : null,
              story.stakeNote ? ["Their stake", story.stakeNote] : null,
              ["Filed with the SEC", timeAgo(item.filing_date, now)],
            ].filter(Boolean) as [string, string][];
            return (
              <ScrollView key={item.id} style={{ width }} showsVerticalScrollIndicator={false} contentContainerStyle={styles.page}>
                <View style={styles.text}>
                  <View style={styles.company}>
                    <TickerAvatar ticker={item.company?.ticker} logoUrl={item.company?.logo_url} size={40} />
                    <View style={styles.flex}>
                      <AppText variant="subheading" numberOfLines={1}>{item.company?.ticker ?? "—"}</AppText>
                      <AppText variant="caption" numberOfLines={1}>{item.company?.company_name}</AppText>
                    </View>
                  </View>
                  {near ? (
                    <View style={styles.amountLine}>
                      <TickingNumber
                        value={item.total_value}
                        text={`+${formatCompactCurrency(item.total_value)}`}
                        symbol={item.id}
                        armed={false}
                        rollIn
                        variant="hero"
                        style={styles.amount}
                        split
                        digitWidth={HERO.digit}
                        testID="story-amount-figure"
                      />
                    </View>
                  ) : (
                    <AppText style={styles.amount}> </AppText>
                  )}
                  {onOpenInsider ? (
                    <Touchable
                      onPress={() => onOpenInsider(item)}
                      haptic="tick"
                      scale={0.98}
                      hitSlop={{ top: 8, bottom: 8 }}
                      style={styles.whoLink}
                      accessibilityRole="link"
                      accessibilityLabel={`${role ? `${owner}, ${role}` : owner}. Insider profile`}
                      testID="story-insider"
                    >
                      <AppText variant="body" color={colors.textSecondary} numberOfLines={2} style={[styles.who, styles.whoText]}>
                        {role ? `${owner}, ${role}` : owner}
                      </AppText>
                      <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
                    </Touchable>
                  ) : (
                    <AppText variant="body" color={colors.textSecondary} numberOfLines={2} style={styles.who}>
                      {role ? `${owner}, ${role}` : owner}
                    </AppText>
                  )}
                </View>
                <View style={{ height: chartH, marginTop: spacing.xl }}>
                  {near && line && line.closes.length >= 2 ? (
                    <Sparkline
                      values={line.closes}
                      width={width}
                      height={chartH}
                      captionInset={gutter}
                      markers={markerAt >= 0 ? [{ index: markerAt, kind: "buy" }] : []}
                      captions={markerAt >= 0 ? [{ index: markerAt, kind: "buy", label: `${role ?? "Insider"} bought` }] : []}
                    />
                  ) : null}
                </View>
                <View style={styles.text}>
                  {since !== null ? (
                    <AppText variant="body" color={colors.textSecondary} style={styles.since}>
                      The stock is{" "}
                      <AppText variant="body" tabular color={since >= 0 ? colors.buy : colors.sell} style={styles.medium}>
                        {changeLabel(since, 1)}
                      </AppText>{" "}
                      since the buy
                    </AppText>
                  ) : null}
                  {near ? <StoryTradeNote trade={item} style={since !== null ? undefined : styles.noteFirst} /> : <View style={styles.noteSpace} />}
                  {facts.map(([label, value]) => (
                    <View key={label} style={styles.fact}>
                      <AppText variant="caption">{label}</AppText>
                      <AppText variant="figure" tabular numberOfLines={1} style={styles.factValue}>{value}</AppText>
                    </View>
                  ))}
                </View>
              </ScrollView>
            );
          })}
        </ScrollView>
        {current ? (
          <View style={styles.text}>
            <Button title={`View ${current.company?.ticker ?? "company"}`} onPress={() => onOpenCompany(current)} testID="story-open-company" />
          </View>
        ) : null}
      </View>
      <ShareCardSheet spec={shareSpec} visible={sharing} onClose={() => setSharing(false)} />
      </HeroSourceContext.Provider>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1, minWidth: 0 },
  medium: { ...fonts.medium },
  bar: { flexDirection: "row", alignItems: "center", paddingHorizontal: gutter - 10, gap: spacing.sm, height: 52 },
  progress: { flex: 1, flexDirection: "row", gap: 4 },
  tick: { flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.borderStrong },
  tickOn: { backgroundColor: colors.text },
  text: { paddingHorizontal: gutter },
  company: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.md },
  amountLine: { marginTop: spacing.xl },
  amount: { ...fonts.serif, fontSize: 76, lineHeight: 80, letterSpacing: -1.6, color: colors.buy },
  who: {},
  whoLink: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", maxWidth: "100%", minHeight: 30 },
  whoText: { flexShrink: 1 },
  since: { marginTop: spacing.md },
  page: { paddingBottom: spacing.md },
  noteFirst: { marginTop: spacing.sm },
  noteSpace: { height: 66 },
  fact: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  factValue: { flexShrink: 1, textAlign: "right" },
}));
