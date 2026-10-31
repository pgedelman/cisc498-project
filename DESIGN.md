---
name: InsiderPulse
description: Graphite trading-app surface. The platform sans, white for everything interactive, green and red only for money moving, bordered cards on a near-black page, the price line as the hero.
colors:
  background: "#0C0D10"
  surface: "#15171B"
  surface-raised: "#1E2127"
  border: "rgba(255,255,255,0.07)"
  border-strong: "rgba(255,255,255,0.12)"
  text: "#F5F5F7"
  text-secondary: "#A4A7AE"
  text-muted: "#8A8D94"
  text-faint: "#5E616A"
  primary: "#F5F5F7"
  on-primary: "#0C0D10"
  green: "#30D158"
  green-muted: "rgba(48,209,88,0.12)"
  red: "#FF453A"
  red-muted: "rgba(255,69,58,0.12)"
  yellow: "#FFD60A"
typography:
  hero:
    fontFamily: "SF Pro / Inter"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  title:
    fontFamily: "SF Pro / Inter"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  heading:
    fontFamily: "SF Pro / Inter"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  subheading:
    fontFamily: "SF Pro / Inter"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "SF Pro / Inter"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.4
  caption:
    fontFamily: "SF Pro / Inter"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.38
  micro:
    fontFamily: "SF Pro / Inter"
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
lends four things only — the platform face (SF Pro on iOS, Inter elsewhere), a graphite palette
where white is the only interactive colour and green / red mean money, a dense-but-airy
list rhythm, and one signature move: **insider trades drawn as dots on the stock's price line**.
Navigation and controls stay native (tab bar, pushed screens, segmented controls, sheets).

## Colors

- `background` is graphite, not black; `surface` cards sit on it with a 1px `border` so they read
  as objects; `surface-raised` is for controls on a card, quotes and monogram fallbacks.
- `primary` is white. Buttons, the active tab, selected pills, links and the watchlist "+" are
  white on dark or dark on white. There is no brand accent colour.
- `green` = buying / up, `red` = selling / down (the iOS system pair). They colour amounts, %
  changes, chart lines, trade dots and the two value pills. They never colour buttons, links,
  headings, decoration or icons at rest.
- `yellow` marks warnings only (new risk factors). No other accent exists.
- The company page is the one rich moment: a soft wash of the ticker's monogram colour fades from
  the top of the page behind the logo and price (`HeroBackdrop`).
- Text: `text` for primary, `text-secondary` for second lines, `text-muted` for captions,
  `text-faint` only for dividers, icons at rest and disabled states (it is under 4.5:1 on black).
- Dark only. The app ships in Dark Mode; a light theme is not a goal.

## Typography

SF Pro on iOS (the system face) and Inter elsewhere, weights 400 / 500 / 600 / 700. Numbers are tabular everywhere they sit in a
column or update live. Scale steps are obvious: 40 / 30 / 20 / 16 / 15 / 13 / 12; nothing under 12.
Tickers are bold 16 in rows; company names are 13 secondary under them, never beside them.
Headings carry their own weight: no eyebrow labels above them.

## Layout

20pt gutter. Lists are flat rows (64pt, logo 40, 12 gap) separated by hairlines inset to the text.
Cards are reserved for featured content: a big insider buy, the market strip, the next earnings
date, the latest filing. Never a card inside a card. Sections are separated by 24pt above the
heading and 8pt below it. Every tappable thing is at least 44pt tall.

## Elevation & Depth

Near flat. Depth is a surface step plus a 1px `border` on cards; `surface-raised` on `surface`
for things inside a card. No shadows, no glows, no blur.

## Shapes

Logos and monograms are rounded squares (radius 28% of size, like an app icon). Cards 20pt radius,
small cards 14, value pills 8, selected pills full pill.
Charts: 2pt lines, round caps, a soft vertical gradient under the line, 5pt dots for trades.

## Components

- **StockRow** — logo · ticker (bold) + name (secondary) · optional third line only when it carries
  information · right column: primary number bold, small caption under it.
- **TradeCard** — a StockRow whose right column is the amount in green / red text with the time
  under it. Pills are not used in trade lists.
- **ValuePill / ChangePill** — solid green or red pill, 30pt tall, used for % change in the
  watchlist and market strip only.
- **Chip** — a quiet fact: 13pt icon + 12.5 semibold text in its colour, no tinted box, 14pt apart
  (new risks, revenue change, dropped risks).
- **Card** — surface + 1px border + 20pt radius, 16pt padding; featured content only.
- **Sparkline / PriceChart** — Skia; colour follows the range's direction; dots for insider trades.
- **Skeleton** — surface-raised blocks shaped like the final content; never a spinner mid-content.
- **InfoButton** — ⓘ that opens a bottom sheet; explanations live there, not on the screen.

## Do's and Don'ts

- Do hide a section that has no data; don't show an empty box or a dash in a hero slot.
- Do put time on the right under the number; don't make a third grey line for it.
- Do keep one chart style across the app; don't mix bar styles or line weights.
- Don't add scores, ratings, gauges or labels like Bullish / Strong — removed on purpose.
- Don't use coloured left borders, gradient text, emoji icons or glass effects.
- Don't colour a button, link or tab green: green is money, white is interactive.
