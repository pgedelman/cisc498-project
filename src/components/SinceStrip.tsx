import { StyleSheet, View } from "react-native";
import { type SinceItem, visitAgo } from "../lib/lastVisit";
import { colors, fonts, gutter, radius, themed, typeScale } from "../theme";
import { AppText } from "./AppText";
import { FadeScroll, SnapItem } from "./FadeScroll";
import { Touchable } from "./Touchable";
import { TickerAvatar } from "./ui";

const MAX = 8;

/**
 * "Since you were last here": a small-caps line and one row of chips, each a
 * watched company and what is new at it (an insider trade, a filing, an
 * earnings result). Drawn only when there is something new; never on the
 * first run.
 */
export function SinceStrip({ items, since, now, onOpen }: { items: SinceItem[]; since: number | null; now: number; onOpen: (item: SinceItem) => void }) {
  if (since === null || items.length === 0) return null;
  const shown = items.slice(0, MAX);
  return (
    <View style={styles.strip} testID="since-strip">
      <AppText variant="tag" color={colors.accent} numberOfLines={1} style={styles.label} accessibilityRole="header">
        Since you were last here
        <AppText variant="tag">{`  ${visitAgo(since, now)}`}</AppText>
      </AppText>
      <FadeScroll inset={gutter} contentContainerStyle={styles.chips}>
        {shown.map((item) => (
          <SnapItem key={item.id} id={item.id}>
          <Touchable
            onPress={() => onOpen(item)}
            haptic="tick"
            style={styles.chip}
            accessibilityRole="button"
            accessibilityLabel={`${item.ticker}: ${item.text}`}
            testID={`since-${item.kind}-${item.ticker}`}
          >
            <TickerAvatar ticker={item.ticker} logoUrl={item.logoUrl} size={24} />
            <AppText style={styles.ticker} numberOfLines={1}>{item.ticker}</AppText>
            {item.tone ? <View style={[styles.dot, { backgroundColor: item.tone === "buy" ? colors.buy : colors.sell }]} /> : null}
            <AppText style={styles.text} numberOfLines={1}>{item.text}</AppText>
          </Touchable>
          </SnapItem>
        ))}
        {items.length > shown.length ? (
          <View style={styles.rest}>
            <AppText variant="tag">{`+${items.length - shown.length} more`}</AppText>
          </View>
        ) : null}
      </FadeScroll>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  strip: { paddingTop: 14 },
  label: { paddingHorizontal: gutter },
  chips: { gap: 8, paddingTop: 10 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 44,
    paddingLeft: 10,
    paddingRight: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  ticker: { ...fonts.monoMedium, fontSize: typeScale.small.fontSize, letterSpacing: 0.3, color: colors.text },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { ...typeScale.label, color: colors.textSecondary },
  rest: { justifyContent: "center", paddingHorizontal: 6 },
}));
