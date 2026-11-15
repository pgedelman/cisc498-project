import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useState } from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "../../components/AppText";
import { BrandMark } from "../../components/BrandMark";
import { Button } from "../../components/Button";
import { IconButton } from "../../components/ui";
import { PriceChart } from "../../components/Charts";
import type { AppStackParamList } from "../../navigation/types";
import { colors, fonts, gutter, spacing, themed } from "../../theme";

type Props = NativeStackScreenProps<AppStackParamList, "Welcome">;

/** Invented lines for the illustrations: no company, no amounts. */
const RISE = [20, 20.6, 20.2, 21.1, 21.8, 21.3, 22.4, 23.3, 22.8, 23.9, 24.8, 24.1, 25.3, 26.2, 25.6, 26.8, 27.9, 27.2, 28.6, 29.8, 29.1, 30.4, 31.6, 30.9, 32.3, 33.7, 33.0, 34.6];
const DIP = [30, 30.8, 31.5, 30.9, 31.8, 32.6, 31.7, 30.2, 28.9, 27.6, 27.9, 26.8, 27.4, 28.3, 27.8, 28.9, 29.7, 29.2, 30.4, 31.5, 30.9, 32.2, 33.4, 32.8, 34.1, 35.3, 34.7, 36.2];

const PAGES = [
  {
    title: "See what insiders are buying",
    body: "Every open-market buy and sale by executives and directors, minutes after it reaches the SEC.",
    values: RISE,
    marks: [{ index: 16, kind: "buy" as const, label: "CEO bought" }],
  },
  {
    title: "Right on the price chart",
    body: "Each trade is a dot on the stock's line, so you can see what happened next.",
    values: DIP,
    marks: [
      { index: 5, kind: "sell" as const, label: "CFO sold" },
      { index: 11, kind: "buy" as const, label: "3 insiders bought" },
    ],
  },
  {
    title: "Filings and earnings, in plain English",
    body: "What changed in each 10-K and 10-Q, who reports next, and whether insiders bought first.",
    values: RISE.map((v, i) => v + (i > 18 ? (i - 18) * 0.9 : 0)),
    marks: [{ index: 19, kind: "buy" as const, label: "Bought before earnings" }],
  },
];

/** Shown when someone without an account asks for one: three swipeable pages that show the product working, then sign up or sign in. */
export function WelcomeScreen({ navigation }: Props) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== page) setPage(next);
  };
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.brand}>
        <BrandMark size="small" />
        {navigation.canGoBack() ? (
          <View style={styles.close}>
            <IconButton icon="close" label="Not now" onPress={() => navigation.goBack()} testID="welcome-close" />
          </View>
        ) : null}
      </View>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={32} style={styles.flex}>
        {PAGES.map((p, i) => (
          <View key={p.title} style={[styles.page, { width }]}>
            <View accessible style={styles.art} accessibilityLabel="Illustration: insider trades captioned on a stock's price line">
              {Math.abs(i - page) <= 1 ? (
                <PriceChart key={`${i}-${page === i}`} values={p.values} markers={p.marks} captions={p.marks} captionInset={gutter} height={230} interactive={false} />
              ) : null}
            </View>
            <View style={styles.copy}>
              <AppText style={styles.title} accessibilityRole="header">{p.title}</AppText>
              <AppText variant="body" color={colors.textSecondary} style={styles.body}>{p.body}</AppText>
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {PAGES.map((p, i) => (
          <View key={p.title} style={[styles.dot, i === page && styles.dotOn]} />
        ))}
      </View>
      <View style={styles.actions}>
        <Button title="Create an account" onPress={() => navigation.navigate("Register")} testID="welcome-start" />
        <Button title="I already have an account" variant="ghost" onPress={() => navigation.navigate("Login")} testID="welcome-login" />
      </View>
    </SafeAreaView>
  );
}

const styles = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  brand: { paddingHorizontal: gutter, paddingTop: spacing.lg, flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  close: { marginRight: -10 },
  page: { flex: 1, justifyContent: "center" },
  art: { height: 230 },
  copy: { paddingHorizontal: gutter, paddingTop: spacing.xxl, gap: spacing.md },
  title: { ...fonts.serif, fontSize: 42, lineHeight: 46, letterSpacing: -0.4, color: colors.text },
  body: { fontSize: 18, lineHeight: 26 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, paddingVertical: spacing.lg },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.borderStrong },
  dotOn: { width: 20, backgroundColor: colors.text },
  actions: { paddingHorizontal: gutter, paddingBottom: spacing.md, gap: spacing.xs },
}));
