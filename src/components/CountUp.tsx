import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";
import { AppText, type AppTextProps } from "./AppText";

/**
 * A number that glides to its value when it first loads and whenever what it
 * stands for changes (`source`: a stored close giving way to a live quote, a
 * scrubbed chart letting go), and otherwise follows its value at once, so a
 * live tick can be shown as a tick. Returns the number to show and whether
 * it is still on its way. `instant` and Reduce Motion never glide.
 */
export function useSettle(value: number, { source, instant = false, duration = 650 }: { source: string; instant?: boolean; duration?: number }) {
  const reduceMotion = useReducedMotion();
  const still = instant || reduceMotion;
  const [shown, setShown] = useState(still ? value : 0);
  const [settling, setSettling] = useState(!still);
  const from = useRef(shown);
  const last = useRef<string | null>(null);
  const moving = useRef(!still);
  useEffect(() => {
    const glide = !still && from.current !== value && (last.current !== source || moving.current);
    last.current = source;
    if (!glide) {
      from.current = value;
      moving.current = false;
      setShown(value);
      setSettling(false);
      return;
    }
    moving.current = true;
    setSettling(true);
    const start = from.current;
    const t0 = Date.now();
    let frame: ReturnType<typeof requestAnimationFrame>;
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / duration);
      const next = t >= 1 ? value : start + (value - start) * (1 - Math.pow(2, -10 * t));
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(step);
      else {
        moving.current = false;
        setSettling(false);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, source, still, duration]);
  return { shown, settling };
}

/**
 * A number that rolls to its new value instead of jumping: prices, amounts
 * and stats count up when they load and glide when they change. `instant`
 * (used while a finger scrubs the chart) and Reduce Motion skip the roll.
 */
export function CountUp({
  value,
  format,
  instant = false,
  duration = 650,
  ...text
}: { value: number; format: (value: number) => string; instant?: boolean; duration?: number } & AppTextProps) {
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState(instant || reduceMotion ? value : 0);
  const from = useRef(shown);
  useEffect(() => {
    if (instant || reduceMotion || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = from.current;
    const t0 = Date.now();
    let frame: ReturnType<typeof requestAnimationFrame>;
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / duration);
      const eased = 1 - Math.pow(2, -10 * t);
      const next = t >= 1 ? value : start + (value - start) * eased;
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, instant, reduceMotion, duration]);
  return (
    <AppText tabular {...text}>
      {format(shown)}
    </AppText>
  );
}
