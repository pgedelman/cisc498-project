---
name: InsiderPulse
description: True-black trading-app surface. One sans, two signal colours (mint up, orange-red down), flat rows, few cards, the price line as the hero.
colors:
  background: "#000000"
  surface: "#111113"
  surface-raised: "#1C1C1F"
  border: "#232327"
  text: "#FFFFFF"
  text-secondary: "#A1A1A8"
  text-muted: "#8E8E93"
  text-faint: "#6B6B72"
  mint: "#21CE99"
  mint-muted: "rgba(33,206,153,0.14)"
  orange-red: "#F45531"
  orange-red-muted: "rgba(244,85,49,0.14)"
  amber: "#FFB020"
  on-signal: "#000000"
typography:
  hero:
    fontFamily: "Inter"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Inter"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  heading:
    fontFamily: "Inter"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  subheading:
    fontFamily: "Inter"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Inter"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.4
  caption:
    fontFamily: "Inter"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.38
  micro:
    fontFamily: "Inter"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.33
rounded:
  sm: "8px"
  md: "14px"
  lg: "20px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
  gutter: "20px"
components:
  row:
    height: "64px"
    padding: "12px 20px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "16px"
  value-pill-up:
    backgroundColor: "{colors.mint}"
    textColor: "{colors.on-signal}"
    rounded: "{rounded.sm}"
    height: "30px"
    padding: "0 10px"
  value-pill-down:
    backgroundColor: "{colors.orange-red}"
    textColor: "{colors.on-signal}"
    rounded: "{rounded.sm}"
    height: "30px"
    padding: "0 10px"
  chip:
    rounded: "{rounded.pill}"
    padding: "3px 8px"
    typography: "{typography.micro}"
---

## Overview

InsiderPulse is an Operate surface: a retail investor on a phone wants the fact, fast. The world
lends four things only — Inter, a true-black palette with two signal colours, a dense-but-airy
list rhythm, and one signature move: **insider trades drawn as dots on the stock's price line**.
Navigation and controls stay native (tab bar, pushed screens, segmented controls, sheets).

## Colors

- `background` is pure black; `surface` cards sit on it without borders; `surface-raised` is for
  controls on a card and monogram fallbacks.
- `mint` = buying / up, `orange-red` = selling / down. They colour numbers, lines, dots and the two
  value pills. They never colour decoration, headings or icons at rest.
- `amber` marks warnings only (new risk factors). No other accent exists.
- Text: `text` for primary, `text-secondary` for second lines, `text-muted` for captions,
  `text-faint` only for dividers, icons at rest and disabled states (it is under 4.5:1 on black).
- Dark only. The app ships in Dark Mode; a light theme is not a goal.

## Typography

Inter at every role, weights 400 / 500 / 600 / 700. Numbers are tabular everywhere they sit in a
column or update live. Scale steps are obvious: 40 / 30 / 20 / 16 / 15 / 13 / 12; nothing under 12.
Tickers are bold 16 in rows; company names are 13 secondary under them, never beside them.
Headings carry their own weight: no eyebrow labels above them.

## Layout

20pt gutter. Lists are flat rows (64pt, logo 40, 12 gap) separated by hairlines inset to the text.
Cards are reserved for featured content: a big insider buy, the market strip, the next earnings
date, the latest filing. Never a card inside a card. Sections are separated by 24pt above the
heading and 8pt below it. Every tappable thing is at least 44pt tall.

## Elevation & Depth

Flat. Depth is surface colour only (`surface` on `background`, `surface-raised` on `surface`).
No shadows, no glows, no blur.

## Shapes

Logos and monograms are circles. Cards 20pt radius, small cards 14, value pills 8, chips full pill.
Charts: 2pt lines, round caps, a soft vertical gradient under the line, 5pt dots for trades.

## Components

- **StockRow** — logo · ticker (bold) + name (secondary) · optional third line only when it carries
  information · right column: primary number bold, small caption under it.
- **TradeCard** — a StockRow whose right column is the amount in mint / orange-red text with the
  time under it. Pills are not used in trade lists.
- **ValuePill / ChangePill** — solid mint or orange-red pill, 30pt tall, used for % change in the
  watchlist and market strip only.
- **Chip** — icon + micro text on a 12% tint of its colour: counts and tags (new risks, revenue).
- **Sparkline / PriceChart** — Skia; colour follows the range's direction; dots for insider trades.
- **Skeleton** — surface-raised blocks shaped like the final content; never a spinner mid-content.
- **InfoButton** — ⓘ that opens a bottom sheet; explanations live there, not on the screen.

## Do's and Don'ts

- Do hide a section that has no data; don't show an empty box or a dash in a hero slot.
- Do put time on the right under the number; don't make a third grey line for it.
- Do keep one chart style across the app; don't mix bar styles or line weights.
- Don't add scores, ratings, gauges or labels like Bullish / Strong — removed on purpose.
- Don't use coloured left borders, gradient text, emoji icons or glass effects.
