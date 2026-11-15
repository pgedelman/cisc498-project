/**
 * The moments when there is nothing to show: still loading, nothing there,
 * or it did not load. They are set like the rest of the page, straight on it
 * and flush with the gutter: a small-caps label, a serif sentence, one quiet
 * line of detail in the mono face, and at most one action. No icon, no box:
 * only a small line-and-dot drawing above the label that moves a little
 * (`StateMark`).
 */

import type { Ionicons } from "@expo/vector-icons";
import { Component, type ComponentProps, type ReactNode, useEffect } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { colors, fonts, gutter, radius, spacing, themed } from "../theme";
import { emptyMark, errorMark, type StateMarkKind } from "../lib/stateMark";
import { AppText } from "./AppText";
import { StateMark } from "./StateMark";
import { Touchable } from "./Touchable";

interface StateProps {
  /** The small drawing above the label. */
  mark?: StateMarkKind;
  /** Small-caps line above the sentence: what kind of moment this is. */
  label: string;
  /** The sentence, in the serif. */
  title: string;
  /** One quiet line under it. */
  detail?: string | null;
  actionLabel?: string;
  onAction?: () => void;
  /**
   * Inside a section of a longer page (a company's trades, Home's shelves):
   * a smaller sentence and no space above, because the section heading is
   * already there.
   */
  compact?: boolean;
  /** No side padding: the parent already keeps the gutter. */
  flush?: boolean;
  style?: ViewStyle;
  testID?: string;
}

function StateView({ mark, label, title, detail, actionLabel, onAction, compact = false, flush = false, style, testID }: StateProps) {
  if (compact) {
    // One row, like the rows it stands in for: the words on the left, the action on the right.
    return (
      <View style={[styles.compact, flush && styles.flush, style]} testID={testID}>
        <View style={styles.compactText}>
          {mark ? <StateMark kind={mark} small /> : null}
          <AppText variant="eyebrow" color={colors.accent}>{label}</AppText>
          <AppText variant="rowTitle" style={styles.titleCompact}>{title}</AppText>
          {detail ? <AppText variant="mono" style={styles.detailCompact} numberOfLines={3}>{detail}</AppText> : null}
        </View>
        {actionLabel && onAction ? (
          <Touchable
            onPress={onAction}
            haptic="tap"
            scale={0.96}
            hitSlop={{ top: 6, bottom: 6 }}
            style={styles.actionCompact}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
          >
            <AppText style={styles.actionTextCompact}>{actionLabel}</AppText>
          </Touchable>
        ) : null}
      </View>
    );
  }
  return (
    <View style={[styles.full, flush && styles.flush, style]} testID={testID}>
      {mark ? <StateMark kind={mark} /> : null}
      <AppText variant="eyebrow" color={colors.accent}>{label}</AppText>
      <AppText variant="lead" accessibilityRole="header" style={styles.title}>
        {title}
      </AppText>
      {detail ? (
        <AppText variant="mono" style={styles.detail} numberOfLines={4}>
          {detail}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <Touchable
          onPress={onAction}
          haptic="tap"
          scale={0.96}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
        >
          <AppText style={styles.actionText}>{actionLabel}</AppText>
        </Touchable>
      ) : null}
    </View>
  );
}

/**
 * Nothing to show, and that is the answer. `title` is the sentence and
 * `message` the quiet line under it. (`icon` is accepted for older call
 * sites and not drawn: these moments carry no icon.)
 */
export function EmptyState({
  title,
  message,
  label = "Nothing yet",
  actionLabel,
  onAction,
  compact,
  flush,
}: {
  icon?: ComponentProps<typeof Ionicons>["name"];
  title: string;
  message: string;
  label?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  flush?: boolean;
}) {
  return <StateView mark={emptyMark(label)} label={label} title={sentence(title)} detail={message} actionLabel={actionLabel} onAction={onAction} compact={compact} flush={flush} testID="empty-state" />;
}

/** It did not load. Says whether the phone is offline or the server answered badly, and offers one retry. */
export function ErrorState({ message, onRetry, compact }: { message: string; onRetry?: () => void; compact?: boolean }) {
  const offline = /offline|can't be reached|network/i.test(message);
  return (
    <StateView
      mark={errorMark(offline)}
      label={offline ? "No connection" : "Not loaded"}
      title={offline ? "You're offline." : "This didn't load."}
      detail={offline ? "The server can't be reached. Anything saved on this phone still shows." : message}
      actionLabel={onRetry ? "Try again" : undefined}
      onAction={onRetry}
      compact={compact}
      testID="error-state"
    />
  );
}

/** A title set as a sentence: "No reports yet" reads "No reports yet." */
function sentence(text: string): string {
  return /[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;
}

/**
 * Waiting with nothing to draw yet (restoring the session): the label in the
 * mono face over a short brass rule that breathes. Screens with a known
 * shape use skeletons instead.
 */
export function LoadingView({ label }: { label?: string }) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion) return;
    pulse.value = withRepeat(withTiming(0.25, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(pulse);
  }, [reduceMotion, pulse]);
  const rule = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return (
    <View accessible style={styles.loading} accessibilityRole="progressbar" accessibilityLabel={label ?? "Loading"}>
      <AppText variant="eyebrow">{label ?? "Loading"}</AppText>
      <Animated.View style={[styles.rule, rule]} />
    </View>
  );
}

/**
 * Catches a screen that throws while drawing, so the person sees a sentence
 * and a way out instead of a blank page. "Start again" drops whatever screen
 * was open (`onReset`) and draws the app afresh.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; onReset?: () => void }, { failed: boolean; round: number }> {
  state = { failed: false, round: 0 };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("[app] a screen failed to draw", error);
  }

  render() {
    if (this.state.failed) {
      return (
        <View style={styles.boundary}>
          <StateView
            mark="error"
            label="Something broke"
            title="This screen couldn't be shown."
            detail="Nothing was lost. Starting again takes you back to Today."
            actionLabel="Start again"
            onAction={() => {
              this.props.onReset?.();
              this.setState((s) => ({ failed: false, round: s.round + 1 }));
            }}
            testID="error-boundary"
          />
        </View>
      );
    }
    // A new key after a reset, so the tree below is built from nothing.
    return <View key={this.state.round} style={styles.fill}>{this.props.children}</View>;
  }
}

const styles = themed(() => StyleSheet.create({
  fill: { flex: 1 },
  boundary: { flex: 1, justifyContent: "center", backgroundColor: colors.background },
  full: { paddingHorizontal: gutter, paddingTop: spacing.xxl + spacing.sm, paddingBottom: spacing.xxl },
  compact: { flexDirection: "row", alignItems: "center", gap: spacing.lg, paddingHorizontal: gutter, paddingVertical: spacing.md },
  compactText: { flex: 1, minWidth: 0 },
  detailCompact: { marginTop: 4, letterSpacing: 0 },
  flush: { paddingHorizontal: 0 },
  title: { marginTop: 10 },
  titleCompact: { marginTop: 4 },
  detail: { marginTop: 10, fontSize: 13, lineHeight: 19, letterSpacing: 0, maxWidth: 320 },
  action: {
    alignSelf: "flex-start",
    marginTop: spacing.xl,
    minHeight: 48,
    paddingHorizontal: 26,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  actionCompact: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    alignItems: "center",
    justifyContent: "center",
  },
  actionText: { ...fonts.semibold, fontSize: 15, color: colors.onPrimary },
  actionTextCompact: { ...fonts.medium, fontSize: 13.5, color: colors.text },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: colors.background },
  rule: { width: 28, height: 2, borderRadius: 1, backgroundColor: colors.accent },
}));
