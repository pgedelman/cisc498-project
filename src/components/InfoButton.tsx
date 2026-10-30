import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";

/** A small ⓘ that opens a sheet with the explanation, so screens don't carry paragraphs of text. */
export function InfoButton({ title, lines }: { title: string; lines: string[] }) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={12}
        style={styles.button}
        accessibilityRole="button"
        accessibilityLabel={`About: ${title}`}
      >
        <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]} onPress={() => {}}>
            <View style={styles.handle} />
            <AppText variant="heading">{title}</AppText>
            {lines.map((line, i) => (
              <AppText key={i} variant="body" color={colors.textMuted}>
                {line}
              </AppText>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: { padding: 2 },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surfaceRaised,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: gutter,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  handle: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: colors.textFaint, marginBottom: spacing.sm },
});
