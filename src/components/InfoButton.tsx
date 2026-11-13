import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { colors, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Sheet } from "./Sheet";

/** A small ⓘ that opens a short sheet with the explanation, so screens don't carry paragraphs of text. Drag it down or tap outside to close. */
export function InfoButton({ title, lines }: { title: string; lines: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={12}
        style={styles.button}
        accessibilityRole="button"
        accessibilityLabel={`About: ${title}`}
      >
        <Ionicons name="information-circle-outline" size={22} color={colors.textMuted} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} detent="content">
        <View style={styles.sheet}>
          <AppText variant="heading" accessibilityRole="header">{title}</AppText>
          {lines.map((line, i) => (
            <AppText key={i} variant="body" color={colors.textSecondary} style={styles.line}>
              {line}
            </AppText>
          ))}
        </View>
      </Sheet>
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  button: { padding: 2 },
  sheet: { paddingHorizontal: gutter, paddingTop: spacing.xs, paddingBottom: spacing.xl, gap: spacing.md },
  line: { lineHeight: 24 },
}));
