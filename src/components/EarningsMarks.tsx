import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { colors, fonts, themed } from "../theme";
import { AppText } from "./AppText";

/** The company chart's line stops this far short of the right edge (END_ROOM in Charts.tsx). */
const END_ROOM = 16;

/**
 * Small brass "E" marks under the company chart, one at each past earnings
 * report inside the range on screen, placed on the same scale as the line.
 * The brass "E" is its own caption: the chart has no legend row. Decoration
 * for screen readers: the Timeline and the Earnings view say it in words.
 */
export function EarningsMarks({ marks }: { marks: { day: string; p: number }[] }) {
  const [width, setWidth] = useState(0);
  if (marks.length === 0) return null;
  return (
    <View
      style={styles.row}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="company-earnings-marks"
    >
      {width > 0
        ? marks.map((m) => (
            <View key={m.day} style={[styles.mark, { left: m.p * (width - END_ROOM) - 6 }]}>
              <View style={styles.tick} />
              <AppText style={styles.e}>E</AppText>
            </View>
          ))
        : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { height: 18, marginTop: 2 },
  mark: { position: "absolute", top: 0, width: 12, alignItems: "center" },
  tick: { width: 1, height: 4, backgroundColor: colors.accent },
  e: { ...fonts.monoMedium, fontSize: 11, lineHeight: 13, color: colors.accent },
}));
