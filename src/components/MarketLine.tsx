import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { useNow } from "../hooks/useNow";
import { marketState, type MarketPhase } from "../lib/marketClock";
import { colors, themed } from "../theme";
import { AppText } from "./AppText";

/** The market's state as a dot: green while it trades, grey before and after hours, a ring while closed. */
export function MarketDot({ phase }: { phase: MarketPhase }) {
  return (
    <View
      style={[
        styles.dot,
        phase === "open" ? { backgroundColor: colors.buy } : phase === "closed" ? [styles.ring, { borderColor: colors.textMuted }] : { backgroundColor: colors.textMuted },
      ]}
    />
  );
}

/**
 * One quiet line on whether the US stock market is trading: "Market open,
 * closes in 2h 14m", "Pre-market, opens in 1h 20m", "Market closed, opens
 * Mon 9:30 AM ET". It keeps its own clock, so the countdown stays right
 * without redrawing the screen around it.
 */
export function MarketLine({ style }: { style?: StyleProp<ViewStyle> }) {
  const now = useNow(15_000);
  const state = marketState(now);
  return (
    <View style={[styles.line, style]} accessible accessibilityRole="text" accessibilityLabel={state.spoken} testID="market-line">
      <MarketDot phase={state.phase} />
      <AppText variant="micro" numberOfLines={1} maxFontSizeMultiplier={1.15} style={styles.text}>
        {state.label}
      </AppText>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 7, minWidth: 0 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  ring: { borderWidth: 1.5 },
  text: { flexShrink: 1, color: colors.textMuted },
}));
