import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { describeTransactionCode } from "../lib/format";
import { colors, fonts, radius, themed, typeScale } from "../theme";
import { AppText } from "./AppText";

const toneColors = () => ({
  buy: { fg: colors.buy, icon: "arrow-up" as const },
  sell: { fg: colors.sell, icon: "arrow-down" as const },
  neutral: { fg: colors.neutral, icon: "swap-horizontal" as const },
});

/**
 * A transaction's kind as a coloured word with its arrow (no tint behind it): green purchases, red open-market sales,
 * grey everything else. Pass `routine` for a planned, tax or option sale: it
 * is grey, never red.
 */
export function TransactionBadge({ code, routine = false }: { code: string; routine?: boolean }) {
  const info = describeTransactionCode(code);
  const tone = toneColors()[routine ? "neutral" : info.tone];
  return (
    <View accessible
      style={styles.badge}
      accessibilityLabel={`${info.label}: ${info.description}`}
    >
      <Ionicons name={tone.icon} size={12} color={tone.fg} />
      <AppText style={[styles.text, { color: tone.fg }]}>{info.label}</AppText>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  text: { ...fonts.semibold, fontSize: typeScale.small.fontSize, letterSpacing: 0.3, textTransform: "uppercase" },
}));
