---
name: InsiderPulse
description: Annotated Tape. The financial pages' market-close chart at night. An ink-navy page, paper white for everything interactive, mint and coral only for money moving, prices set big in a wide grotesk, and insider trades captioned right on the price line.
colors:
  background: "#070B14"
  surface: "#0D1424"
  surface-raised: "#152038"
  border: "rgba(160,180,255,0.10)"
  border-strong: "rgba(160,180,255,0.16)"
  text: "#EEF2FF"
  text-secondary: "#A7B2CC"
  text-muted: "#8C97B2"
  text-faint: "#56607A"
  tab-inactive: "#75809B"
  primary: "#F4F6FB"
  on-primary: "#070B14"
  buy: "#3BE3A5"
  on-buy: "#04140D"
  buy-muted: "rgba(59,227,165,0.12)"
  sell: "#FF6A5C"
  on-sell: "#1A0503"
  sell-muted: "rgba(255,106,92,0.12)"
  neutral-fill: "#26314B"
  warning: "#FFC94D"
typography:
  hero:
    fontFamily: "Archivo Expanded ExtraBold"
    fontSize: "44px"
    lineHeight: "50px"
    letterSpacing: "-1.4px"
  display:
    fontFamily: "Archivo Expanded ExtraBold"
    fontSize: "34px"
    lineHeight: "40px"
    letterSpacing: "-0.9px"
  title:
    fontFamily: "Archivo Expanded ExtraBold"
    fontSize: "28px"
    lineHeight: "34px"
    letterSpacing: "-0.6px"
  figure:
    fontFamily: "Archivo Expanded ExtraBold"
    fontSize: "15px"
    lineHeight: "20px"
    letterSpacing: "-0.2px"
  heading:
    fontFamily: "SF Pro / Inter"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: "25px"
  subheading:
    fontFamily: "SF Pro / Inter"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: "21px"
  body:
    fontFamily: "SF Pro / Inter"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "21px"
  caption:
    fontFamily: "SF Pro / Inter"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  micro:
    fontFamily: "SF Pro / Inter"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
rounded:
  sm: "8px"
  md: "14px"
  lg: "22px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
  gutter: "20px"
motion:
  fast: "180ms"
  chart: "700ms, exponential ease-out"
components:
  caption-pill:
    height: "22px"
    rounded: "11px"
    padding: "0 9px"
    typography: "11.5px bold, tabular"
    backgroundColor: "{colors.buy} | {colors.sell}"
    textColor: "{colors.on-buy} | {colors.on-sell}"
  trade-dot:
    size: "10px on the company chart, 9px on cards"
    ring: "2px of {colors.background}"
  card:
    backgroundColor: "{colors.surface}"
    border: "1px {colors.border}"
    rounded: "{rounded.lg}"
  segmented:
    track: "{colors.surface} with 1px {colors.border}, radius 10, padding 2"
    thumb: "{colors.neutral-fill}, radius 8, height 30"
---

## Overview

InsiderPulse is an Operate surface: a retail investor on a phone wants the fact, fast, often on the
train. The look comes from the financial press's market-close chart, where the line carries its own
captions. It contributes four things: a tinted ink-navy palette, a wide display face for money,
a calm list rhythm, and one signature move: **insider trades drawn as captioned dots on the price
line**. Navigation and controls stay native (tab bar, pushed screens, segmented controls, sheets).

The redesign was explored as three directions on a Claude Design canvas (Annotated Tape, Box Score,
Departures); Annotated Tape was chosen.

## Colors

- `background` is ink navy, not grey; every surface is tinted from it. `surface` cards carry a
  1px `border`; `surface-raised` is for things on a card and for skeletons.
- `primary` is paper white. Buttons, the active tab, selected range pills, links and the watchlist
  "+" are white on ink or ink on white. There is no brand accent colour.
- `buy` (mint) = buying / up, `sell` (coral) = selling / down. They colour amounts, % changes,
  chart lines, trade dots and caption pills. Direction is always also carried by a sign, arrow or
  verb ("bought", "sold"), never by colour alone.
- `warning` (amber) marks new risks only.
- Text: `text` primary, `text-secondary` for second lines, `text-muted` for captions, `text-faint`
  only for icons at rest and dividers (under 4.5:1), `tab-inactive` for tab labels at rest.
- Dark only.

## Typography

Two voices. **Archivo Expanded** (ExtraBold, bundled in `assets/fonts`, OFL) sets money and screen
titles: the company price, the big-buy amount, list amounts and prices (`figure`), screen titles
("Today", "Insiders") and earnings day names. Everything else is the platform face: SF Pro on iOS,
Inter elsewhere. Numbers are tabular wherever they line up or update live. Nothing under 11.5px.
Headings carry their own weight: no eyebrow labels above them.

## Layout

20pt gutter. Lists are flat rows (64pt, logo 40, 12 gap) separated by hairlines inset to the text.
Cards are for featured content: the week's biggest buy (one full-width card at a time with page
dots), the next earnings date, the latest filing, reporting-soon tiles. The market strip is a
banded row with hairline rules, not three cards. Never a card inside a card. Every tappable thing
is at least 44pt tall.

## The signature: captioned trade dots

- Every key insider trade is a dot on the price line with a 2px ring of the page colour.
- The two biggest (by net dollars) also get a **caption pill** ("CEO bought $10.0M", "2 insiders
  bought $751K") joined to the dot by a 1px leader. Captions sit above a dot low on the chart and
  below a dot high on the chart, clamp inside the chart's edges, and a second caption that would
  collide flips sides or is dropped. `tradeCaptions` in `src/lib/prices.ts` picks and words them.
- Captions hide while the user scrubs, so the crosshair reads cleanly.
- The biggest-buy cards on Home use the same caption ("CEO bought") on their 3-month line.

## Motion

One authored moment: on the company page the price line draws itself in from the left (700ms,
exponential ease-out) when the data or range changes, then the dots and captions fade in. With
Reduce Motion on it appears at once. Everything else is native navigation motion.

## Shapes

Logos and monograms are rounded squares (28% of size). Cards 22pt radius, small cards 18, value
pills 8, caption pills and selected range pills fully round. Charts: 2pt lines, round caps, a soft
vertical gradient under the line.

## Do's and Don'ts

- Do hide a section that has no data; don't show an empty box or a dash in a hero slot.
- Do keep money in the display face and words in the platform face.
- Don't add scores, ratings, gauges or labels like Bullish / Strong: removed on purpose.
- Don't use coloured left borders, gradient text, glows, emoji icons or glass effects.
- Don't colour a button, link or tab mint: mint is money, white is interactive.
