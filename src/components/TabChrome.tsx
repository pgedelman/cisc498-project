/**
 * The header of a tab stays at the top of its page. The page's own header
 * (`ScreenHeader`, `BrandBar`) is written inside the list, as it always was;
 * when the list sits in a tab's frame (`BrandRefreshView`) the header is
 * drawn by the frame instead, pinned over the top of the list, and the list
 * keeps a blank of the same height where it stood. So the three actions are
 * always in reach, the title settles as the page scrolls under it, and what
 * scrolls under dissolves into a soft edge instead of running into the clock.
 *
 * A screen changes nothing to get this: the frame and the header find each
 * other through a context. A header with no frame around it (a test, a page
 * that does not pull to refresh) is drawn in place, as before.
 */

import { type ComponentRef, createContext, type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { runOnJS, type SharedValue, useAnimatedReaction, useAnimatedStyle } from "react-native-reanimated";
import { hairline, useIncreaseContrast } from "../lib/accessibilitySettings";
import { edgeOpacity, HEADER } from "../lib/chrome";
import { ScrollEdge } from "./FadeScroll";

/** A header as the frame draws it. */
export interface PinnedHeader {
  node: ReactNode;
  /** The room it takes at the top of the page. */
  height: number;
  /** How much of that must hide what scrolls under it: down to the foot of its line. */
  solid: number;
}

export interface HeaderStore {
  get(): PinnedHeader | null;
  /** `owner` is the header in the list; only the one that is showing can take itself down. */
  set(owner: object, header: PinnedHeader | null): void;
  subscribe(listener: () => void): () => void;
}

/** Holds the header a page asked for, for the frame that draws it. */
export function createHeaderStore(): HeaderStore {
  let header: PinnedHeader | null = null;
  let shownBy: object | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => header,
    set(owner, next) {
      if (next === null) {
        if (shownBy !== owner) return;
        shownBy = null;
      } else {
        shownBy = owner;
      }
      if (header === next) return;
      header = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** What a tab's list shares with the header pinned over it. */
export interface TabFrame {
  /** How far the list has scrolled from its top (UI thread); below zero while it is pulled down. */
  scrollY: SharedValue<number>;
  /** How far a pull holds the page below its resting place (an iPhone's pull to refresh); 0 otherwise. */
  shift: SharedValue<number>;
  header: HeaderStore;
}

export interface TabChrome {
  frame: TabFrame;
  /**
   * "over": the header is laid over the top of a list that runs under the
   * status bar. "above": it stands above a list that starts below the status
   * bar and keeps its own top (headings that stick there).
   */
  mode: "over" | "above";
}

export const TabChromeContext = createContext<TabChrome | null>(null);

/** The frame this header is pinned in, when it is being drawn by one: its scroll position drives the title. */
export function usePinnedFrame(): TabFrame | null {
  return useContext(PinnedFrameContext);
}
const PinnedFrameContext = createContext<TabFrame | null>(null);

/**
 * Wraps the header of a tab's page. In a tab's frame it hands the header to
 * the frame, which draws it pinned, and keeps `height` of blank in its place
 * (none when the frame stands the header above the list). With no frame it
 * simply draws the header here.
 */
export function Pinned({ height, solid, children }: { height: number; solid: number; children: ReactNode }) {
  const chrome = useContext(TabChromeContext);
  const [owner] = useState(() => ({}));
  const store = chrome?.frame.header;
  // On every render: the header's elements are new each time the page draws (its actions close over the page's state).
  useLayoutEffect(() => {
    store?.set(owner, { node: children, height, solid });
  });
  useLayoutEffect(() => () => store?.set(owner, null), [store, owner]);
  if (!chrome) return <>{children}</>;
  return chrome.mode === "over" ? <View style={{ height }} testID="pinned-header-room" /> : null;
}

/**
 * The header a tab's page asked for, drawn by the frame. Over the list it
 * follows a pull down (so the brand mark shows in the gap above it) and
 * otherwise stays put; a soft edge of the page colour comes in behind it as
 * soon as anything scrolls under.
 */
export function PinnedBand({ chrome }: { chrome: TabChrome }) {
  const { frame, mode } = chrome;
  const { scrollY, shift } = frame;
  const over = mode === "over";
  const more = useIncreaseContrast();
  const header = useSyncExternalStore(frame.header.subscribe, frame.header.get, frame.header.get);
  /** Something has scrolled under the header: its blank parts must no longer pass a tap on to a row nobody can see. */
  const [under, setUnder] = useState(false);
  useAnimatedReaction(
    () => scrollY.value > 1,
    (now, before) => {
      if (now !== before) runOnJS(setUnder)(now);
    },
  );
  const follow = useAnimatedStyle(() => ({ transform: [{ translateY: over ? Math.max(0, shift.value) : 0 }] }));
  const edge = useAnimatedStyle(() => ({ opacity: edgeOpacity(scrollY.value) }));
  const band = useRef<ComponentRef<typeof Animated.View>>(null);
  const shown = !!header;
  useEffect(() => (shown ? wheelThrough(band.current) : undefined), [shown]);
  if (!header) return null;
  return (
    <Animated.View
      ref={band}
      // At rest a finger on the header's blank parts still scrolls and pulls the page, as when the header was part of it.
      // (In the style too: an animated view on the web drops the prop.)
      pointerEvents={over && !under ? "box-none" : "auto"}
      style={[over ? styles.over : styles.above, { pointerEvents: over && !under ? "box-none" : "auto" }, follow]}
      testID="pinned-header"
    >
      {over ? (
        <ScrollEdge side="top" height={header.height + HEADER.tail} solid={header.solid} animatedStyle={edge} testID="header-edge" />
      ) : (
        // Above the list the header hides nothing; only the fade hangs over the list's top.
        <ScrollEdge side="top" height={HEADER.tail} style={styles.hang} animatedStyle={edge} testID="header-edge" />
      )}
      {/* With the phone's Increase Contrast on, a plain line marks where the page passes under the header. */}
      {more ? <Animated.View pointerEvents="none" style={[styles.line, { top: header.solid, height: hairline(true).width, backgroundColor: hairline(true).color }, edge]} testID="header-line" /> : null}
      <PinnedFrameContext.Provider value={frame}>{header.node}</PinnedFrameContext.Provider>
    </Animated.View>
  );
}

interface WheelTarget {
  addEventListener?: (type: "wheel", listener: (e: WheelLike) => void, options?: { passive: boolean }) => void;
  removeEventListener?: (type: "wheel", listener: (e: WheelLike) => void) => void;
  contains?: (other: unknown) => boolean;
}
interface WheelLike {
  clientX: number;
  clientY: number;
  deltaY: number;
}
interface Scrollable {
  scrollHeight: number;
  clientHeight: number;
  scrollTop: number;
  parentElement: Scrollable | null;
}

/**
 * The web only. Once the page has scrolled under it, the pinned header takes
 * the pointer (so a click on its blank parts cannot open a row nobody can
 * see), and a browser then sends a mouse wheel over the header to the header,
 * which does not scroll. The wheel is handed on to the list underneath, so
 * the page moves wherever the pointer rests. Returns how to stop.
 */
export function wheelThrough(node: unknown, doc: { elementsFromPoint?: (x: number, y: number) => unknown[] } | undefined = typeof document === "undefined" ? undefined : document, styleOf: (el: unknown) => { overflowY?: string } = (el) => getComputedStyle(el as Element)): (() => void) | undefined {
  const target = node as WheelTarget | null;
  if (Platform.OS !== "web" || !target?.addEventListener || !doc?.elementsFromPoint) return undefined;
  const onWheel = (e: WheelLike) => {
    for (const el of doc.elementsFromPoint?.(e.clientX, e.clientY) ?? []) {
      if (target.contains?.(el)) continue;
      // The first thing under the header that can scroll up and down: the tab's list.
      let s = el as Scrollable | null;
      while (s && !(s.scrollHeight > s.clientHeight + 1 && /auto|scroll/.test(styleOf(s).overflowY ?? ""))) s = s.parentElement;
      if (s) {
        s.scrollTop += e.deltaY;
        return;
      }
    }
  };
  target.addEventListener("wheel", onWheel, { passive: true });
  return () => target.removeEventListener?.("wheel", onWheel);
}

const styles = StyleSheet.create({
  over: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 2 },
  // In the flow, over the list that follows it, so the fade can hang down onto the list.
  above: { zIndex: 2 },
  hang: { top: "100%" },
  line: { position: "absolute", left: 0, right: 0 },
});
