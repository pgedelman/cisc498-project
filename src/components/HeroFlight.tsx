import { createContext, type RefObject, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dimensions, Platform, StyleSheet, View, type ViewInstance } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { flightAt, flightDuration, onScreen, pickSource, type Rect, type Touch } from "../lib/heroFlight";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { gutter, spacing, themed } from "../theme";

/**
 * Nothing cuts: when a company is opened from a row, tile, chip or the tape,
 * its logo lifts off the place that was tapped and travels to the top of the
 * company page while the page arrives underneath it.
 *
 * It is an overlay above the navigator, not a shared-element transition of
 * the navigation library: every company logo on screen registers itself, a
 * new company page says where its logo will sit, and a copy flies between
 * the two. It only decorates the ordinary push. If the tapped logo cannot be
 * found, the page has no logo slot in time, anything measures off screen, or
 * Reduce Motion is on, the page simply opens the way it always has.
 */

/** The size of the logo at the top of a company page. */
export const HERO_LOGO = 48;
/** How long a logo waits for the page to say where its logo is before giving up. */
const WAIT_FOR_PAGE_MS = 700;
/** While flying, the landing place is read again this often, in case the page settles late. */
const HOMING_MS = 60;

/** Draws a mark (a portrait, a fund's logo) at a size, for what flies when it is not a company logo. */
export type DrawMark = (size: number) => React.ReactNode;

interface Source {
  ref: RefObject<ViewInstance | null>;
  logoUrl?: string | null;
  /** How to draw it in the air, when it is not a company logo. */
  draw?: RefObject<DrawMark | null>;
  setHidden: (hidden: boolean) => void;
  /** Web only: where it was when the finger went down, and which touch that was. */
  seen?: { rect: Rect; at: number };
}

interface Flight {
  id: number;
  /** What flies: a company's ticker, or "MEMBER:<id>", "FUND:<id>" (see `heroKey`). */
  ticker: string;
  logoUrl?: string | null;
  draw?: DrawMark | null;
  /** Where it lifts off; null while the logos on screen are still being measured. */
  from: Rect | null;
  /**
   * Where it lands; null until that is known. It is first the place the last
   * flight landed (the top of a company page does not move), so the logo can
   * leave at once, and then the place the new page reports.
   */
  to: Rect | null;
  /** True once the new page has said where its logo is. */
  confirmed: boolean;
  duration: number;
  /** When it is due to land (ms). */
  landsAt: number;
}

const sources = new Map<string, Set<Source>>();
const targets = new Map<string, RefObject<ViewInstance | null>>();
const logos = new Map<string, string>();
const listeners = new Set<() => void>();
let flight: Flight | null = null;
let lifted: Source | null = null;
/** Where the first flight should land, worked out from the bar's height before any page has been measured. */
let expected: Rect | null = null;
/** Where the last flight of each kind landed (a company page's logo, a member's portrait, a fund's logo), and how wide the window was then. */
const lastLandings = new Map<string, { rect: Rect; width: number }>();
/** The kind of page a key lands on: "company", "member" or "fund". */
const kindOf = (name: string) => (/^[A-Z]+:/.test(name) ? name.slice(0, name.indexOf(":")) : "company");
let touch: Touch | null = null;
let count = 0;
/** False until the overlay is mounted, and while Reduce Motion is on. */
let enabled = false;

const key = (ticker: string | null | undefined) => (ticker ?? "").toUpperCase();

function set(next: Flight | null) {
  flight = next;
  listeners.forEach((l) => l());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const current = () => flight;

/** Where a view is in the window. Replaceable, because a test has no layout to measure. */
let measure = measureInWindow;
export function setHeroMeasure(fn: ((ref: RefObject<ViewInstance | null>) => Promise<Rect | null>) | null) {
  measure = fn ?? measureInWindow;
}

function measureInWindow(ref: RefObject<ViewInstance | null>): Promise<Rect | null> {
  return new Promise((resolve) => {
    const node = ref.current;
    if (!node || typeof node.measureInWindow !== "function") return resolve(null);
    const timer = setTimeout(() => resolve(null), 120);
    node.measureInWindow((x, y, width, height) => {
      clearTimeout(timer);
      resolve({ x, y, width, height });
    });
  });
}

/** Where the finger last went down. Called from the app's root for every touch. */
export function noteTouch(x: number, y: number) {
  touch = { x, y, at: Date.now() };
}

function end(id: number) {
  if (flight?.id !== id) return;
  lifted?.setHidden(false);
  lifted = null;
  set(null);
}

/** Reads where the page's logo sits and, once two readings agree, sends the logo there (or corrects its course). */
async function depart(id: number) {
  const target = flight?.id === id ? targets.get(flight.ticker) : undefined;
  if (!flight || flight.id !== id || !flight.from || flight.confirmed || !target) return;
  let seen = await measure(target);
  // A page that has only just been laid out can still move (the bar above it is sized natively a moment later).
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 34));
    const again = await measure(target);
    const settled = !!seen && !!again && Math.abs(seen.x - again.x) < 0.5 && Math.abs(seen.y - again.y) < 0.5;
    seen = again;
    if (settled) break;
  }
  if (flight?.id !== id || !flight.from || flight.confirmed) return;
  const window = Dimensions.get("window");
  if (!onScreen(seen, window)) return end(id);
  lastLandings.set(kindOf(flight.ticker), { rect: seen, width: window.width });
  const now = Date.now();
  const airborne = flight.to !== null;
  const duration = airborne ? flight.duration : flightDuration(flight.from, seen);
  const landsAt = airborne ? Math.max(flight.landsAt, now + 110) : now + duration;
  set({ ...flight, to: seen, confirmed: true, duration, landsAt });
  setTimeout(() => end(id), landsAt - now + 24);
}

/**
 * A company page has just been pushed: find the logo that was tapped and
 * lift it. Called from the navigator, so every way of opening a company
 * takes part without knowing about it.
 */
export function launchFlight(ticker: string) {
  const name = key(ticker);
  const list = [...(sources.get(name) ?? [])];
  if (!enabled || !name || list.length === 0) return;
  if (flight) end(flight.id);
  const id = ++count;
  // Set before anything is measured, so the page's own logo never shows for a frame first.
  set({ id, ticker: name, logoUrl: logos.get(name), draw: null, from: null, to: null, confirmed: false, duration: 0, landsAt: 0 });
  // On the web the page being left is taken out of the layout as soon as the new one is shown, so its logos are
  // read when the finger goes down instead (see the layer). On a phone the page stays laid out under the new one.
  const at = touch?.at;
  Promise.all(list.map((s) => (s.seen && s.seen.at === at ? Promise.resolve(s.seen.rect) : measure(s.ref)))).then((rects) => {
    if (flight?.id !== id) return;
    const chosen = pickSource(rects, touch, Date.now(), Dimensions.get("window"));
    if (chosen === null) return end(id);
    const source = list[chosen];
    lifted = source;
    source.setHidden(true);
    const from = rects[chosen] as Rect;
    // The top of a page is where it was last time, so the mark leaves for it straight away;
    // the page confirms or corrects the place when it has laid itself out.
    const last = lastLandings.get(kindOf(name));
    const known = last && last.width === Dimensions.get("window").width ? last.rect : kindOf(name) === "company" ? expected : null;
    const duration = known ? flightDuration(from, known) : 0;
    set({ id, ticker: name, from, to: known, confirmed: false, duration, landsAt: Date.now() + duration, logoUrl: source.logoUrl ?? logos.get(name), draw: source.draw?.current ?? null });
    depart(id);
    setTimeout(() => {
      if (flight?.id === id && !flight.confirmed) end(id);
    }, WAIT_FOR_PAGE_MS);
  });
}

/** False inside a sheet or a full-screen story: those are separate windows, and logos in them never fly. */
export const HeroSourceContext = createContext(true);

/**
 * For a company logo: registers it as a place a flight can start from, and
 * says when it is hidden because its copy is in the air. Costs a ref and an
 * entry in a map; nothing subscribes or renders until a flight picks it.
 */
export function useHeroSource(ticker: string | null | undefined, logoUrl?: string | null, draw?: DrawMark) {
  const ref = useRef<ViewInstance | null>(null);
  const drawRef = useRef<DrawMark | null>(draw ?? null);
  drawRef.current = draw ?? null;
  const [hidden, setHidden] = useState(false);
  const active = useContext(HeroSourceContext);
  const name = key(ticker);
  useEffect(() => {
    if (!active || !name) return;
    if (logoUrl) logos.set(name, logoUrl);
    const source: Source = { ref, logoUrl, draw: drawRef, setHidden };
    const group = sources.get(name) ?? new Set<Source>();
    group.add(source);
    sources.set(name, group);
    return () => {
      group.delete(source);
      if (group.size === 0) sources.delete(name);
    };
  }, [active, name, logoUrl]);
  return { ref, hidden };
}

/** The logo a company page already knows for a ticker, from wherever it was last seen (before the page's own data loads). */
export function rememberedLogo(ticker: string | null | undefined): string | undefined {
  return logos.get(key(ticker));
}

/**
 * For the logo slot at the top of a company page: registers it as where a
 * flight lands, and says when to keep it hidden (a copy is on its way).
 */
export function useHeroTarget(ticker: string | null | undefined) {
  const ref = useRef<ViewInstance | null>(null);
  const flying = useSyncExternalStore(subscribe, current, current);
  const name = key(ticker);
  useEffect(() => {
    if (!name) return;
    targets.set(name, ref);
    if (flight?.ticker === name) depart(flight.id);
    return () => {
      if (targets.get(name) === ref) targets.delete(name);
    };
  }, [name]);
  return { ref, hidden: !!name && flying?.ticker === name };
}

/**
 * The overlay the flying logo is drawn on. Mounted once, above the navigator.
 * `renderLogo` draws a company logo at a size (the app's `TickerAvatar`).
 */
export function HeroFlightLayer({ renderLogo }: { renderLogo: (ticker: string, logoUrl: string | null | undefined, size: number) => React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const flying = useSyncExternalStore(subscribe, current, current);
  const layer = useRef<ViewInstance | null>(null);
  const top = useContext(SafeAreaInsetsContext)?.top ?? 0;

  // A company page's logo sits one gutter in, just under the navigation bar. Only a first aim: the page corrects it.
  useEffect(() => {
    const bar = Platform.select({ ios: 44, android: 56, default: 64 }) as number;
    expected = { x: gutter, y: top + bar + spacing.sm, width: HERO_LOGO, height: HERO_LOGO };
    return () => {
      expected = null;
    };
  }, [top]);

  useEffect(() => {
    enabled = !reduceMotion;
    return () => {
      enabled = false;
    };
  }, [reduceMotion]);

  // The web has no touch events for a mouse; the native root notes touches itself (see App).
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const down = (e: { clientX: number; clientY: number }) => {
      noteTouch(e.clientX, e.clientY);
      const at = touch?.at ?? 0;
      for (const group of sources.values()) {
        for (const source of group) {
          const box = (source.ref.current as unknown as { getBoundingClientRect?: () => Rect } | null)?.getBoundingClientRect?.();
          source.seen = box ? { rect: { x: box.x, y: box.y, width: box.width, height: box.height }, at } : undefined;
        }
      }
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, []);

  return (
    <View ref={layer} style={styles.layer} pointerEvents="none" collapsable={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {flying?.from ? (
        <HeroSourceContext.Provider value={false}>
          <Flying key={flying.id} flight={flying as Flight & { from: Rect }} layer={layer} renderLogo={renderLogo} />
        </HeroSourceContext.Provider>
      ) : null}
    </View>
  );
}

/** One logo in the air. It sits exactly over the tapped logo until the page says where to land, then goes there. */
function Flying({
  flight: f,
  layer,
  renderLogo,
}: {
  flight: Flight & { from: Rect };
  layer: RefObject<ViewInstance | null>;
  renderLogo: (ticker: string, logoUrl: string | null | undefined, size: number) => React.ReactNode;
}) {
  // Drawn at the larger of the two sizes and scaled down, so it is sharp at both ends.
  const drawn = Math.max(f.from.width, f.to?.width ?? HERO_LOGO);
  const progress = useSharedValue(0);
  const toX = useSharedValue(f.from.x);
  const toY = useSharedValue(f.from.y);
  const toSize = useSharedValue(f.from.width);
  /** Where the overlay itself starts in the window (normally the corner). */
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const from = f.from;
  const landing = f.to;

  useEffect(() => {
    layer.current?.measureInWindow?.((x, y) => {
      originX.value = x;
      originY.value = y;
    });
  }, [layer, originX, originY]);

  const started = useRef(false);
  const confirmed = f.confirmed;
  useEffect(() => {
    if (!landing) return;
    if (!started.current) {
      started.current = true;
      toX.value = landing.x;
      toY.value = landing.y;
      toSize.value = landing.width;
      progress.value = withTiming(1, { duration: f.duration, easing: Easing.bezier(0.3, 0, 0.15, 1) });
    } else {
      // The page put its logo somewhere else than expected: bend the course towards it.
      toX.value = withTiming(landing.x, { duration: 90 });
      toY.value = withTiming(landing.y, { duration: 90 });
      toSize.value = withTiming(landing.width, { duration: 90 });
    }
    if (!confirmed) return;
    // Homing: if the page's logo still moves while this one is in the air, it follows.
    const target = targets.get(f.ticker);
    let aim = landing;
    const timer = setInterval(() => {
      if (!target) return;
      measure(target).then((now) => {
        if (!now || !onScreen(now, Dimensions.get("window"))) return;
        if (Math.abs(now.x - aim.x) > 0.5) toX.value = withTiming(now.x, { duration: 90 });
        if (Math.abs(now.y - aim.y) > 0.5) toY.value = withTiming(now.y, { duration: 90 });
        aim = now;
      });
    }, HOMING_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landing, confirmed]);

  const style = useAnimatedStyle(() => {
    const at = flightAt(from, { x: toX.value, y: toY.value, width: toSize.value, height: toSize.value }, progress.value);
    return {
      transform: [
        { translateX: at.cx - drawn / 2 - originX.value },
        { translateY: at.cy - drawn / 2 - originY.value },
        { scale: at.size / drawn },
      ],
    };
  });

  return (
    <Animated.View style={[styles.flying, { width: drawn, height: drawn }, style]} testID="hero-flight">
      {f.draw ? f.draw(drawn) : renderLogo(f.ticker, f.logoUrl, drawn)}
    </Animated.View>
  );
}

/** For tests: forget every logo, landing place and flight. */
export function resetHeroFlight() {
  sources.clear();
  targets.clear();
  logos.clear();
  flight = null;
  lifted = null;
  lastLandings.clear();
  touch = null;
  measure = measureInWindow;
  listeners.forEach((l) => l());
}

const styles = themed(() => StyleSheet.create({
  layer: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  flying: { position: "absolute", left: 0, top: 0 },
}));

/** The key a non-company mark flies under: "MEMBER:<id>", "FUND:<id>" (company logos fly under their ticker). */
export function heroKey(kind: "member" | "fund", id: string | null | undefined): string | null {
  return id ? `${kind.toUpperCase()}:${id}`.toUpperCase() : null;
}

/**
 * A mark that can lift off when its page is opened (a member's portrait in
 * a Congress row, a fund's logo in a row): registers itself under its key,
 * and is unseen while its copy is in the air. `draw` draws it at a size.
 */
export function HeroSourceMark({ heroKey: name, size, draw }: { heroKey: string | null; size: number; draw: DrawMark }) {
  const hero = useHeroSource(name, null, draw);
  return (
    <View ref={hero.ref} collapsable={false} style={{ width: size, height: size, opacity: hero.hidden ? 0 : 1 }}>
      {draw(size)}
    </View>
  );
}

/** Where a mark lands at the top of its page (a member's portrait, a fund's logo), unseen until its copy arrives. */
export function HeroTargetMark({ heroKey: name, size, draw }: { heroKey: string | null; size: number; draw: DrawMark }) {
  const target = useHeroTarget(name);
  return (
    <View ref={target.ref} collapsable={false} style={{ width: size, height: size, opacity: target.hidden ? 0 : 1 }} testID="hero-mark">
      <HeroSourceContext.Provider value={false}>{draw(size)}</HeroSourceContext.Provider>
    </View>
  );
}
