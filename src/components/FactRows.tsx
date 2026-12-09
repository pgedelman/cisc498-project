/**
 * The facts a detail page keeps under its headline figures: a label and its
 * value on one line, hairlines between, on the page with no box.
 *
 * The top of a fund, insider, member or stake page used to be a grid of mono
 * labels and values. Two or three of those are now the page's headline
 * figures (`StatFigure`); everything else the grid said moves down into rows
 * like these, so nothing is lost and nothing competes with the headline.
 */

import { StyleSheet, type StyleProp, View, type ViewStyle } from "react-native";
import { colors, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { RowDivider } from "./ui";

export interface Fact {
  /** What the value is, in a few words, sentence case: "Reported value". */
  label: string;
  /** The value as the app writes it: "$54.5B", "Nov 16", "None". */
  value: string;
  /** A quiet word after the value that is not part of the figure: "amended". */
  note?: string;
}

/** Rows of facts, one a line. Null, false and undefined entries are left out, so a fact a page cannot state leaves no hole. */
export function FactRows({ facts, style, testID }: { facts: (Fact | null | false | undefined)[]; style?: StyleProp<ViewStyle>; testID?: string }) {
  const shown = facts.filter((f): f is Fact => !!f);
  if (shown.length === 0) return null;
  return (
    <View style={style} testID={testID}>
      {shown.map((fact, i) => (
        <View key={fact.label}>
          {i > 0 ? <RowDivider /> : null}
          <View style={styles.row} accessible accessibilityLabel={`${fact.label}: ${fact.value}${fact.note ? `, ${fact.note}` : ""}`}>
            <AppText variant="body" color={colors.textSecondary} style={styles.label}>{fact.label}</AppText>
            <AppText variant="figure" tabular style={styles.value}>
              {fact.value}
              {fact.note ? <AppText variant="micro">{`  ${fact.note}`}</AppText> : null}
            </AppText>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  // 44pt a row, like every row that can be read with a finger on it; the label gives way to a long value.
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.lg, paddingHorizontal: gutter, minHeight: 44, paddingVertical: 10 },
  label: { flexShrink: 1 },
  value: { flexShrink: 0, maxWidth: "62%", textAlign: "right" },
}));
