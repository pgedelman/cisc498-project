import { useCallback, useEffect, useState } from "react";
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "../../components/AppText";
import { Button } from "../../components/Button";
import { LOGO_BEATS, LOGO_REVEAL_HEIGHT, LOGO_REVEAL_MS, LogoReveal } from "../../components/LogoReveal";
import { Touchable } from "../../components/Touchable";
import { IconButton } from "../../components/ui";
import { navigationRef } from "../../navigation/navigationRef";
import { useWelcomeStore } from "../../store/welcomeStore";
import { colors, fonts, gutter, motion, spacing, themed, typeScale } from "../../theme";

/** Something that arrives with the logo: it fades up between two beats of the opening's clock. */
function Arrive({ progress, beat, children, style }: { progress: SharedValue<number>; beat: readonly [number, number]; children: React.ReactNode; style?: object }) {
  const from = beat[0];
  const to = beat[1];
  const animated = useAnimatedStyle(() => {
    const x = Math.max(0, Math.min(1, (progress.value - from) / (to - from)));
    const eased = 1 - Math.pow(1 - x, 3);
    return { opacity: eased, transform: [{ translateY: (1 - eased) * 12 }] };
  });
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/**
 * The welcome: what the app opens on the first time, before anyone has an
 * account or has said they do not want one. The Keyhole P draws itself, a
 * pulse crosses through its keyhole and lights the dot, and the name settles
 * under it (`LogoReveal`); then three ways on: sign up, log in, or carry on
 * without an account. Any of them is remembered, so it is shown once; Settings
 * can open it again ("Sign up or log in"), and then it carries a close button.
 *
 * It covers the app instead of being a screen in the stack, so the app is
 * already loading underneath and a link that opened the app is not lost.
 * With Reduce Motion the finished logo and the buttons are simply there.
 */
export function WelcomeCover() {
  const visible = useWelcomeStore((s) => s.visible);
  const reopened = useWelcomeStore((s) => s.reopened);
  const answer = useWelcomeStore((s) => s.answer);
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  /** Still drawn while it fades away. */
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  const progress = useSharedValue(reduceMotion ? 1 : 0);
  const idle = useSharedValue(0);
  const cover = useSharedValue(1);

  useEffect(() => {
    if (!visible) return;
    cover.value = 1;
    if (reduceMotion) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: LOGO_REVEAL_MS, easing: Easing.linear });
    // Afterwards the dot lets go of a quiet ring every few seconds.
    idle.value = 0;
    idle.value = withDelay(
      LOGO_REVEAL_MS + 1200,
      withRepeat(withSequence(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), withDelay(1600, withTiming(0, { duration: 0 }))), -1),
    );
    return () => {
      cancelAnimation(progress);
      cancelAnimation(idle);
    };
  }, [visible, reduceMotion, progress, idle, cover]);

  // The store says it is over (an answer, or a session arriving): the cover clears and is removed.
  useEffect(() => {
    if (visible || !mounted) return;
    if (reduceMotion) {
      setMounted(false);
      return;
    }
    cover.value = withTiming(0, { duration: motion.sheetClose, easing: Easing.in(Easing.quad) }, (finished) => {
      if (finished) runOnJS(setMounted)(false);
    });
  }, [visible, mounted, reduceMotion, cover]);

  const go = useCallback(
    (screen: "Register" | "Login" | null) => {
      // The form opens underneath first, so the cover clears onto it.
      if (screen && navigationRef.isReady()) navigationRef.navigate(screen);
      answer();
    },
    [answer],
  );

  // Android's back button closes a welcome that was opened from Settings. On the first open it leaves the app, as usual.
  useEffect(() => {
    if (!visible || !reopened || Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      answer();
      return true;
    });
    return () => sub.remove();
  }, [visible, reopened, answer]);

  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.value }));
  if (!mounted) return null;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.cover, coverStyle]}
      pointerEvents={visible ? "auto" : "none"}
      accessibilityViewIsModal
      importantForAccessibility="yes"
      testID="welcome-cover"
    >
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} bounces={false}>
          <View style={styles.top}>
            {reopened ? <IconButton icon="close" label="Close" onPress={() => go(null)} testID="welcome-cover-close" /> : null}
          </View>
          <View style={styles.stage}>
            {/* A tap on the logo skips to the end of its opening. */}
            <Pressable
              onPress={() => {
                cancelAnimation(progress);
                progress.value = 1;
              }}
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
              style={{ width, height: LOGO_REVEAL_HEIGHT }}
            >
              <LogoReveal width={width} progress={progress} idle={idle} />
            </Pressable>
            <Arrive progress={progress} beat={LOGO_BEATS.name} style={styles.name}>
              <AppText style={styles.wordmark} accessibilityRole="header" maxFontSizeMultiplier={1.2}>InsiderPulse</AppText>
            </Arrive>
            <Arrive progress={progress} beat={LOGO_BEATS.line} style={styles.line}>
              <AppText variant="story" color={colors.textSecondary} style={styles.tagline}>
                What insiders and Congress buy and sell, the moment it is filed.
              </AppText>
            </Arrive>
          </View>
          <Arrive progress={progress} beat={LOGO_BEATS.actions} style={styles.actions}>
            <Button title="Sign up" onPress={() => go("Register")} accessibilityHint="Create an account with your email" testID="welcome-sign-up" />
            <Button title="Log in" variant="secondary" onPress={() => go("Login")} accessibilityHint="For people who already have an account" testID="welcome-log-in" />
            <Touchable
              onPress={() => go(null)}
              haptic="tick"
              scale={0.98}
              style={styles.guest}
              accessibilityRole="button"
              accessibilityLabel="Continue without signing up"
              accessibilityHint="Everything works without an account. You can create one later in Settings."
              testID="welcome-continue"
            >
              <AppText style={styles.guestText}>Continue without signing up</AppText>
            </Touchable>
            <AppText variant="micro" style={styles.small}>
              No account needed. Your watchlist stays on this phone until you create one.
            </AppText>
          </Arrive>
        </ScrollView>
      </SafeAreaView>
    </Animated.View>
  );
}

const styles = themed(() => StyleSheet.create({
  cover: { backgroundColor: colors.background, zIndex: 150, elevation: 150 },
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  top: { minHeight: 44, alignItems: "flex-end", paddingRight: gutter - 10, paddingTop: spacing.sm },
  stage: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingBottom: spacing.lg },
  // The name sits close under the mark: the room the bloom needs is taken back.
  name: { marginTop: -52 },
  wordmark: { ...fonts.semibold, fontSize: typeScale.display.fontSize, lineHeight: typeScale.display.lineHeight, letterSpacing: -0.8, color: colors.text, textAlign: "center" },
  line: { marginTop: spacing.md, paddingHorizontal: gutter },
  tagline: { textAlign: "center", maxWidth: 320 },
  actions: { width: "100%", maxWidth: 440, alignSelf: "center", paddingHorizontal: gutter, paddingBottom: spacing.lg, gap: spacing.sm },
  guest: { minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.lg },
  guestText: { ...fonts.medium, fontSize: typeScale.body.fontSize, lineHeight: typeScale.body.lineHeight, color: colors.text, textDecorationLine: "underline", textDecorationColor: colors.textFaint },
  small: { textAlign: "center", paddingHorizontal: spacing.lg },
}));
