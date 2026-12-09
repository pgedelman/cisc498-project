/**
 * The app's shared visuals: seven small pictures of a fact, each drawn the
 * same way on every tab. A hero or a section carries at most one, under the
 * sentence that says the same thing in words; a ranked list's rows may carry
 * one quiet mark.
 *
 *   SplitBar      parts of one whole as a thin bar (bought against sold)
 *   MagnitudeBar  one value against the list's largest (ranked lists only)
 *   DelayTrack    one trade and its report on a line, the legal limit marked
 *   DelayStrip    many trades as dots along days-to-file, the limit as a rule
 *   ShareRing     a percentage as an arc on a ring, content in the middle
 *   BeatDots      the last few quarters against estimates as marks
 *   StatFigure    one headline stat, a serif figure over a small label
 *
 * All of them take their colours from the theme (both modes), say their
 * fact to a screen reader in one sentence (or are hidden with `decorative`
 * when the words beside them already say it), arrive once and are still
 * with Reduce Motion.
 */

export { BeatDots, type BeatDotsProps, type BeatMark, beatDotsLabel } from "./BeatDots";
export { DelayStrip, type DelayStripProps, delayStripLabel, type StripDot, type StripLayout, stripLayout } from "./DelayStrip";
export { DELAY_TRACK_BARE_HEIGHT, DELAY_TRACK_HEIGHT, delayDays, DelayTrack, type DelayTrackProps, delayTrackLabel } from "./DelayTrack";
export { MagnitudeBar, magnitudeBarLabel, type MagnitudeBarProps, magnitudeShare } from "./MagnitudeBar";
export { ringArc, type RingArc, ringInner, ringOuter, ringShare, ShareRing, type ShareRingProps } from "./ShareRing";
export { SplitBar, splitBarLabel, type SplitBarProps, type SplitPart } from "./SplitBar";
export { StatFigure, statFigureLabel, type StatFigureProps, StatFigures, type StatFiguresProps } from "./StatFigure";
export type { VizCommonProps, VizTextTone, VizTone } from "./shared";
