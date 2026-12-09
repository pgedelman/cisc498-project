import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { analyseLogo, type LogoFit } from "./logoFit";

/**
 * Reads each logo once (`logoPixels.ts`, Skia) and remembers what it holds
 * (`analyseLogo`): in memory for this run, and on the device so the next
 * launch draws every logo already set. One picture is read at a time, in the
 * gaps between frames, so a list scrolling in never waits on it.
 *
 * Where Skia cannot be loaded (tests), nothing is read and every logo is
 * drawn whole, as it always was.
 */

/** A reading, or "whole" when the picture could not be read and is drawn edge to edge. */
type Reading = LogoFit | "whole";

const STORE_KEY = "logo-fits-v1";
const known = new Map<string, Reading>();
const waiting = new Map<string, Set<(r: Reading) => void>>();
const queue: string[] = [];
let busy = false;
let stored: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

type Reader = (uri: string) => Promise<{ px: Uint8Array; natural: number } | null>;
let reader: Reader | null | undefined;
const READ_SIDE = 40;

function getReader(): Reader | null {
  if (reader === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      reader = (require("./logoPixels") as { readLogoPixels?: Reader | null }).readLogoPixels ?? null;
    } catch {
      reader = null;
    }
  }
  return reader;
}

/** A short key for an address (a demo's logo is a whole picture inline). */
export function logoKey(uri: string): string {
  if (uri.length <= 200) return uri;
  let h = 0x811c9dc5;
  for (let i = 0; i < uri.length; i++) h = Math.imul(h ^ uri.charCodeAt(i), 0x01000193);
  return `#${(h >>> 0).toString(36)}:${uri.length}`;
}

function loadStored(): Promise<void> {
  stored ??= AsyncStorage.getItem(STORE_KEY)
    .then((raw) => {
      const saved = raw ? (JSON.parse(raw) as Record<string, Reading>) : {};
      for (const [k, v] of Object.entries(saved)) if (!known.has(k)) known.set(k, v);
    })
    .catch(() => {});
  return stored;
}

function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(known))).catch(() => {});
  }, 2000);
}

function settle(uri: string, reading: Reading) {
  const k = logoKey(uri);
  known.set(k, reading);
  waiting.get(k)?.forEach((cb) => cb(reading));
  waiting.delete(k);
}

async function pump() {
  if (busy) return;
  busy = true;
  await loadStored();
  while (queue.length) {
    const uri = queue.shift()!;
    const k = logoKey(uri);
    if (known.has(k)) {
      settle(uri, known.get(k)!);
      continue;
    }
    let reading: Reading = "whole";
    try {
      const got = await getReader()!(uri);
      reading = (got && analyseLogo(got.px, READ_SIDE, READ_SIDE)) || "whole";
    } catch {
      reading = "whole";
    }
    settle(uri, reading);
    save();
    // Give the frame back before the next picture.
    await new Promise((r) => setTimeout(r, 16));
  }
  busy = false;
}

/**
 * What a logo holds: its reading, null to draw it whole (no reader, or it
 * could not be read), or undefined while it is being read.
 */
export function useLogoFit(uri: string | null | undefined): LogoFit | null | undefined {
  const k = uri ? logoKey(uri) : "";
  const now = (): LogoFit | null | undefined => {
    if (!uri || !getReader()) return null;
    const r = known.get(k);
    return r === undefined ? undefined : r === "whole" ? null : r;
  };
  // Only a nudge to draw again: the reading itself is read from `known` each time.
  const [, nudge] = useState(0);
  const current = now();
  useEffect(() => {
    if (!uri || current !== undefined) return;
    let live = true;
    const cb = () => live && nudge((n) => n + 1);
    if (!waiting.has(k)) {
      waiting.set(k, new Set());
      queue.push(uri);
    }
    waiting.get(k)!.add(cb);
    void pump();
    return () => {
      live = false;
      waiting.get(k)?.delete(cb);
    };
  }, [uri, k, current]);
  return current;
}

/** For tests: forget every reading and use `next` to read pictures (null for none). */
export function resetLogoReader(next?: Reader | null) {
  known.clear();
  waiting.clear();
  queue.length = 0;
  busy = false;
  stored = Promise.resolve();
  reader = next === undefined ? undefined : next;
}
