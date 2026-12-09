import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { colors, gutter, themed } from "../theme";

/**
 * Who and what, side by side above a lead: the one who traded (a fund's
 * logo, a member's portrait) joined by a short rule to the company they
 * traded. The sentence under it says the same in words; screen readers skip it.
 */
export function PairMark({ who, what }: { who: ReactNode; what?: ReactNode }) {
  return (
    <View style={styles.pair} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="pair-mark">
      {who}
      {what ? (
        <>
          <View style={styles.rule}>
            <View style={styles.line} />
            <View style={styles.tip} />
          </View>
          {what}
        </>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  pair: { flexDirection: "row", alignItems: "center", paddingHorizontal: gutter, marginBottom: 14 },
  rule: { width: 30, height: 10, marginHorizontal: 8, justifyContent: "center" },
  line: { height: 1, backgroundColor: colors.textFaint },
  // A small brass point where the line meets what was traded.
  tip: { position: "absolute", right: -1, width: 5, height: 5, borderRadius: 2.5, backgroundColor: colors.accent },
}));
