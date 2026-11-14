import { memo, useEffect, useRef, useState } from "react";
import { PixelRatio, type StyleProp, StyleSheet, type TextStyle, View } from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { digitCell, nextTick, type Tick, type TickSeen, tickSlots } from "../lib/ticking";
import { colors, motion, themed } from "../theme";
import { AppText, type TextVariant, variantText } from "./AppText";

export interface TickingNumberProps {
  /** The number itself; only its direction is read from it. */
  value: number | null;
  /** How it is written: "$192.57", "192.57", "+1.24%". */
  text: string;
  /** Whose number it is. A row reused for another symbol shows the new number without ticking. */
  symbol: string;
  /**
   * True while the number is a live one (a quote or a streamed trade). A
   * change to or from a number that is not (a stored close, a scrubbed chart)
   * passes silently.
   */
  armed?: boolean;
  /** Wash the number green or red as it ticks. Off for a move that is already coloured by its sign. */
  flash?: boolean;
  /** The resting colour. */
  color?: string;
  variant?: TextVariant;
  style?: StyleProp<TextStyle>;
  /**
   * Draw the number one character at a time even at rest. For a proportional
   * face (the serif price), where a row of single characters is not exactly
   * as wide as the same text set in one piece; the number then shrinks to fit
   * its line by itself. Monospaced figures leave this off: they stay one
   * piece of text, and the rolling digits are laid over it.
   */
  split?: boolean;
  /**
   * Split numbers only: the width of every digit, as a fraction of the type
   * size. A face without tabular figures (the serif) sets a 1 much narrower
   * than a 0, so a live price would change width on every tick and the
   * digits beside a rolling one would shuffle sideways. With this each digit
   * sits centred in a cell of one width; "$", the point and commas keep
   * their own.
   */
  digitWidth?: number;
  allowFontScaling?: boolean;
  /** Read by screen readers; the plain text when not given. */
  accessibilityLabel?: string;
  testID?: string;
}

interface Ticking extends Tick {
  id: number;
}

/**
 * A live number. When its value changes, the characters that changed roll
 * (up for a rise, down for a fall) and the whole number is washed green or
 * red, then settles back to its resting colour. Nothing moves the first time
 * it is shown, when the row is reused for another symbol, or while `armed`
 * is false. With Reduce Motion nothing rolls: the colour changes for a
 * moment and goes back. Screen readers get the plain number.
 *
 * It costs one piece of text at rest; the animated digits exist only for the
 * second a tick lasts.
 */
export const TickingNumber = memo(function TickingNumber({
  value,
  text,
  symbol,
  armed = true,
  flash = true,
  color,
  variant = "figure",
  style,
  split = false,
  digitWidth,
  allowFontScaling,
  accessibilityLabel,
  testID,
}: TickingNumberProps) {
  const reduceMotion = useReducedMotion();
  const now: TickSeen = { symbol, text, value, armed };
  const [state, setState] = useState<{ seen: TickSeen; tick: Ticking | null; count: number }>({ seen: now, tick: null, count: 0 });
  let { tick } = state;
  const seen = state.seen;
  if (seen.symbol !== symbol || seen.text !== text || seen.value !== value || seen.armed !== armed) {
    // Derived during render, so the frame that shows the new number is already the first frame of its tick.
    const next = nextTick(seen, now);
    const count = state.count + (next ? 1 : 0);
    tick = next ? { ...next, id: count } : seen.symbol === symbol && seen.text === text ? state.tick : null;
    setState({ seen: now, tick, count });
  }

  const tickId = tick?.id;
  useEffect(() => {
    if (tickId === undefined) return;
    const timer = setTimeout(
      () => setState((s) => (s.tick?.id === tickId ? { ...s, tick: null } : s)),
      motion.tickHold + motion.tickFade + 30,
    );
    return () => clearTimeout(timer);
  }, [tickId]);

  /** The height of one line as laid out (it grows with the phone's text size), for how far a digit rolls. */
  const lineHeight = useRef(0);
  /** Split numbers only: how much the type shrinks so the number fits its line. */
  const [fit, setFit] = useState({ length: text.length, scale: 1 });
  const available = useRef(0);
  if (split && fit.length !== text.length) setFit({ length: text.length, scale: 1 });

  const type = variantText(variant);
  const flat = StyleSheet.flatten([type.style, style]) as TextStyle;
  const rest = color ?? (flat.color as string) ?? colors.text;
  const tone = tick && flash ? (tick.direction === "up" ? colors.buy : colors.sell) : rest;
  const scaled: TextStyle | null =
    split && fit.scale < 1 && typeof flat.fontSize === "number"
      ? { fontSize: flat.fontSize * fit.scale, letterSpacing: (flat.letterSpacing ?? 0) * fit.scale }
      : null;
  const textStyle = [type.style, type.tabular, style, scaled];
  const size = scaled?.fontSize ?? flat.fontSize;
  /** How much the phone's text size setting enlarges this type, so a digit's cell grows with its digit. */
  const grown = allowFontScaling === false ? 1 : Math.min(PixelRatio.getFontScale(), type.maxFontSizeMultiplier);
  const cell = (char: string): TextStyle | null => {
    const width = split && typeof size === "number" ? digitCell(char, size * grown, digitWidth) : null;
    return width === null ? null : { width, textAlign: "center", letterSpacing: 0 };
  };
  const rolling = !!tick && !reduceMotion;
  const height = lineHeight.current || (typeof flat.lineHeight === "number" ? flat.lineHeight : 20);
  const a11y = { accessible: true, accessibilityRole: "text" as const, accessibilityLabel: accessibilityLabel ?? text };
  const hidden = { importantForAccessibility: "no-hide-descendants" as const, accessibilityElementsHidden: true, "aria-hidden": true };

  if (split) {
    return (
      <View
        style={styles.fitLine}
        onLayout={(e) => {
          available.current = e.nativeEvent.layout.width;
        }}
        {...a11y}
        testID={testID}
      >
        <View
          style={styles.row}
          onLayout={(e) => {
            const { width, height: h } = e.nativeEvent.layout;
            lineHeight.current = h;
            // Too wide for its line: shrink the type, as a single piece of text would have.
            if (fit.scale === 1 && available.current > 0 && width > available.current + 0.5) {
              setFit({ length: text.length, scale: Math.max(0.4, Math.floor((available.current / width) * 100) / 100) });
            }
          }}
          {...hidden}
        >
          {rolling && tick ? (
            <Rolling
              key={tick.id}
              tick={tick}
              text={text}
              height={height}
              rest={rest}
              flash={flash}
              textStyle={textStyle}
              maxFontSizeMultiplier={type.maxFontSizeMultiplier}
              allowFontScaling={allowFontScaling}
              spread={false}
              cell={cell}
            />
          ) : (
            [...text].map((char, i) => (
              <AppText key={text.length - 1 - i} variant={variant} style={[textStyle, { color: tone }, cell(char)]} allowFontScaling={allowFontScaling}>
                {char}
              </AppText>
            ))
          )}
        </View>
      </View>
    );
  }

  return (
    <View {...a11y} testID={testID}>
      <AppText
        variant={variant}
        style={[textStyle, { color: tone }, rolling ? styles.unseen : null]}
        allowFontScaling={allowFontScaling}
        numberOfLines={1}
        onLayout={(e) => {
          lineHeight.current = e.nativeEvent.layout.height;
        }}
      >
        {text}
      </AppText>
      {rolling && tick ? (
        <View style={styles.over} pointerEvents="none" {...hidden}>
          <Rolling
            key={tick.id}
            tick={tick}
            text={text}
            height={height}
            rest={rest}
            flash={flash}
            textStyle={textStyle}
            maxFontSizeMultiplier={type.maxFontSizeMultiplier}
            allowFontScaling={allowFontScaling}
            spread
          />
        </View>
      ) : null}
    </View>
  );
});

/**
 * The number in mid-tick, one character at a time: changed characters roll
 * out and in, and every character shares one colour that starts at the
 * tick's green or red and fades to the resting colour. Mounted fresh for
 * each tick, so it always starts from the number it replaces.
 */
function Rolling({
  tick,
  text,
  height,
  rest,
  flash,
  textStyle,
  maxFontSizeMultiplier,
  allowFontScaling,
  spread,
  cell,
}: {
  /** The fixed cell of a character, when the number is set in cells of one width. */
  cell?: (char: string) => TextStyle | null;
  tick: Ticking;
  text: string;
  height: number;
  rest: string;
  flash: boolean;
  textStyle: StyleProp<TextStyle>;
  maxFontSizeMultiplier: number;
  allowFontScaling?: boolean;
  /** Characters share the width equally (a monospaced number laid over its own text). */
  spread: boolean;
}) {
  const roll = useSharedValue(0);
  const wash = useSharedValue(flash ? 1 : 0);
  useEffect(() => {
    roll.value = withTiming(1, { duration: motion.tick, easing: Easing.out(Easing.cubic) });
    if (flash) wash.value = withDelay(motion.tickHold, withTiming(0, { duration: motion.tickFade, easing: Easing.out(Easing.quad) }));
  }, [roll, wash, flash]);

  const lit = tick.direction === "up" ? colors.buy : colors.sell;
  // A rise rolls upwards: the old digit leaves through the top and the new one comes up from below.
  const way = tick.direction === "up" ? 1 : -1;
  const tint = useAnimatedStyle(() => ({ color: interpolateColor(wash.value, [0, 1], [rest, lit]) }));
  const leaving = useAnimatedStyle(() => ({
    opacity: 1 - roll.value,
    transform: [{ translateY: -way * height * roll.value }],
  }));
  const arriving = useAnimatedStyle(() => ({
    opacity: Math.min(1, roll.value * 1.4),
    transform: [{ translateY: way * height * (1 - roll.value) }],
  }));

  const type = { maxFontSizeMultiplier, allowFontScaling, numberOfLines: 1 };
  return (
    <>
      {tickSlots(tick.from, text).map((slot) =>
        slot.changed ? (
          <View key={slot.key} style={[styles.slot, spread ? styles.spread : styles.clip]} testID="tick-roll">
            <Animated.Text {...type} style={[textStyle, cell?.(slot.to), styles.leaving, tint, leaving]}>{slot.from}</Animated.Text>
            <Animated.Text {...type} style={[textStyle, cell?.(slot.to), tint, arriving]}>{slot.to}</Animated.Text>
          </View>
        ) : (
          <View key={slot.key} style={spread ? styles.spread : null}>
            <Animated.Text {...type} style={[textStyle, cell?.(slot.to), tint]}>{slot.to}</Animated.Text>
          </View>
        ),
      )}
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignSelf: "flex-start" },
  fitLine: { alignSelf: "stretch" },
  unseen: { opacity: 0 },
  over: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, flexDirection: "row" },
  slot: { overflow: "hidden", alignItems: "center" },
  spread: { flex: 1, alignItems: "center" },
  /** Clips the roll above and below only: a serif digit may reach a little past its own width. */
  clip: { paddingHorizontal: 6, marginHorizontal: -6 },
  leaving: { position: "absolute", top: 0 },
}));
