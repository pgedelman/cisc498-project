import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "../../components/AppText";
import { BrandMark } from "../../components/BrandMark";
import { PriceChart } from "../../components/Charts";
import { colors, gutter, spacing, themed } from "../../theme";

/** An invented price line for the sign-in illustration: no company, no amounts. */
const DEMO = [
  22.1, 22.6, 22.3, 23.0, 23.4, 23.1, 23.9, 24.6, 24.2, 24.9, 25.8, 25.3, 26.1, 26.9, 27.4, 26.6, 25.9, 25.2, 25.6, 24.9,
  25.4, 26.0, 25.7, 26.5, 27.1, 26.8, 27.6, 28.3, 27.9, 28.8, 29.5, 29.1, 30.0, 30.9, 30.4, 31.3, 32.2, 31.8, 32.9, 33.6,
];
const DEMO_MARKS = [
  { index: 14, kind: "sell" as const, label: "CFO sold" },
  { index: 27, kind: "buy" as const, label: "CEO bought" },
];

/**
 * The signed-out screens. `illustrated` adds the product's signature above
 * the heading: a price line with insider trades captioned on it.
 */
export function AuthLayout({
  title,
  subtitle,
  illustrated = false,
  children,
}: {
  title: string;
  subtitle: string;
  illustrated?: boolean;
  children: ReactNode;
}) {
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false}>
          <View style={styles.inner}>
            <BrandMark size="small" />
            {illustrated ? (
              <View accessible style={styles.art} accessibilityLabel="Illustration: insider trades captioned on a stock's price line">
                <PriceChart values={DEMO} markers={DEMO_MARKS} captions={DEMO_MARKS} captionInset={0} height={168} interactive={false} />
              </View>
            ) : null}
            <View style={styles.heading}>
              <AppText variant="display">{title}</AppText>
              <AppText variant="body" color={colors.textSecondary} style={styles.subtitle}>
                {subtitle}
              </AppText>
            </View>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: gutter, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  inner: { width: "100%", maxWidth: 440, alignSelf: "center", gap: 28 },
  art: { marginTop: spacing.sm },
  heading: { gap: spacing.sm },
  subtitle: { fontSize: 17, lineHeight: 25 },
}));
