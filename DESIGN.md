---
name: InsiderPulse
description: Annotated Tape. The financial pages' market-close chart at night. An ink-navy page with borderless raised cards, paper white for everything interactive, mint and coral only for money moving, prices set in a wide grotesk, and insider trades captioned right on the price line.
colors:
  background: "#060A13"
  surface: "#0E1627"
  surface-raised: "#18233A"
  border: "rgba(160,180,255,0.09)"
  border-strong: "rgba(160,180,255,0.16)"
  text: "#F1F4FC"
  text-secondary: "#A9B4CE"
  text-muted: "#8C97B2"
  text-faint: "#56607A"
  tab-inactive: "#75809B"
  primary: "#F4F6FB"
  on-primary: "#060A13"
  buy: "#3BE3A5"
  on-buy: "#04140D"
  buy-muted: "rgba(59,227,165,0.14)"
  sell: "#FF6A5C"
  on-sell: "#1A0503"
  sell-muted: "rgba(255,106,92,0.15)"
  neutral-fill: "#26314B"
  warning: "#FFC94D"
typography:
  hero:
    fontFamily: "Archivo Expanded ExtraBold"
    fontSize: "46px"
    lineHeight: "52px"
    letterSpacing: "-1.6px"
  display:
    fontFamily: "Archivo Expanded ExtraBold"
    fontSize: "34px"
    lineHeight: "40px"
    letterSpacing: "-0.9px"
  title:
    fontFamily: "Archivo Expanded ExtraBold"
    fontSize: "30px"
    lineHeight: "36px"
    letterSpacing: "-0.8px"
  figure:
    fontFamily: "Archivo Expanded SemiBold"
    fontSize: "15px"
    lineHeight: "20px"
    letterSpacing: "-0.3px"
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
  md: "16px"
  tile: "20px"
  lg: "24px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
  gutter: "20px"
  section: "28-32px above a heading, 12px below"
motion:
  fast: "180ms"
  chart: "700ms, exponential ease-out"
  spring: "damping 28, stiffness 420, mass 0.6 (no bounce)"
components:
  avatar:
    shape: "circle"
    size: "44px in rows, 48 in page heroes, 28 in tiles"
  row:
    minHeight: "68px"
    padding: "12px 20px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    border: "none"
  caption-pill:
    height: "22px"
    rounded: "11px"
    typography: "11.5px bold, tabular"
    backgroundColor: "{colors.buy} | {colors.sell}"
    textColor: "{colors.on-buy} | {colors.on-sell}"
  value-pill:
    height: "28px"
    rounded: "{rounded.sm}"
    backgroundColor: "{colors.buy-muted} | {colors.sell-muted}"
    textColor: "{colors.buy} | {colors.sell}"
  segmented:
    track: "{colors.surface}, radius 12, padding 3"
    thumb: "{colors.neutral-fill}, radius 9, height 34, slides to the selection"
  chip:
    height: "36px"
    rounded: "{rounded.pill}"
    rest: "{colors.surface} with {colors.text-secondary}"
    selected: "{colors.primary} with {colors.on-primary}"
  icon-button:
    size: "40px circle on {colors.surface}; the screen's one primary action is filled {colors.primary}"
  button:
    height: "54px"
    rounded: "{rounded.pill}"
  tab-bar:
    height: "58px + home-indicator inset"
    marker: "28x3px {colors.primary} on the top edge, slides to the active tab"
---

## Overview

InsiderPulse is an Operate surface: a retail investor on a phone wants the fact, fast, often on the
train. The look comes from the financial press's market-close chart, where the line carries its own
captions. It contributes four things: a tinted ink-navy palette, a wide display face for money, a
calm list rhythm, and one signature move: **insider trades drawn as captioned dots on the price
line**. Navigation and controls stay native in structure (tab bar, pushed screens, segmented
controls, sheets, grouped lists).

The direction was chosen from three explored on a Claude Design canvas (Annotated Tape, Box Score,
Departures). This file describes its second pass, which raised the craft level: borderless
surfaces, circular logos, one control hierarchy, touch feedback and motion.

## Colors

- `background` is ink navy, not grey; every surface is tinted from it. `surface` cards are one
  step lighter and carry **no outline**. `surface-raised` is for things on a card and skeletons.
  `border` is only the hairline between list rows and inside grouped lists.
- `primary` is paper white: buttons, the active tab and its marker, selected chips, selected range
  pill, the switch-on track, links. There is no brand accent colour.
- `buy` (mint) = buying / up, `sell` (coral) = selling / down. They colour amounts, % changes,
  chart lines, trade dots and caption pills. Value pills are a soft tint of the colour with the
  colour as text, never a solid block. Direction is always also carried by a sign, arrow or verb.
- `warning` (amber) marks new risks only, in lists and on the report page alike. Risk severity
  (high / medium / low) and management's tone are facts from the filing, not verdicts: they are
  written in weights of white, never in mint, coral or amber.
- Neutral chart bars (revenue, expected EPS) are `#5A6480`, 3.4:1 on the page, so they read as
  data. Placeholder text is `#7D88A3`.
- Text: `text` primary, `text-secondary` for second lines, `text-muted` for captions, `text-faint`
  only for icons at rest and dividers (under 4.5:1), `tab-inactive` for tab labels at rest.
- Dark only.

## Typography

Two voices. **Archivo Expanded** (bundled in `assets/fonts`, OFL) sets money and screen titles:
ExtraBold for the company price, the big-buy amount and screen titles; SemiBold for figures in
rows, tiles, pills and stats. Everything else is the platform face: SF Pro on iOS, Inter elsewhere.
Numbers are tabular wherever they line up or update live. Nothing under 10.5px (tab labels), body
copy 15-16. Headings carry their own weight: no eyebrow labels above them.

## Layout

20pt gutter. A section gets 28-32pt above its heading and 12 below. Lists are flat rows (68pt, logo
44, 12 gap) separated by hairlines inset to the text. Cards are for featured content: the week's
biggest buy (one full-width card at a time with page dots), watchlist and reporting tiles, the
stat strip, the next earnings date, the latest filing, the AI summary. A report's risks and
positives are a flat list with hairlines; the filing's quote is the only inset box. The market
strip is a banded row with hairline rules. Never a card inside a card. Every tappable thing is at least 44pt tall.

## Control hierarchy

One rule on every screen, so a user learns it once:

1. **Segmented control** switches what the screen or section shows (Live trades / Leaderboard,
   This week / Just reported, Risks / Positives / Numbers, Buys & sells / All filings). The thumb
   slides to the selection.
2. **Chips** filter the list under them (Key trades, Buys, Sells...). The selected chip is white.
3. **Range pills** on the chart (1W...2Y): one white pill that slides.

Header actions are round 40pt icon buttons on a soft fill; the account button is a disc with the
user's initial. The one primary action on a screen (add to watchlist) is a white-filled disc.

## The signature: captioned trade dots

- Every key insider trade is a dot on the price line with a 2px ring of the page colour.
- The two biggest (by net dollars) also get a **caption pill** ("CEO bought $10.0M", "2 insiders
  bought $751K") joined to the dot by a 1px leader. Captions sit above a dot low on the chart and
  below a dot high on the chart, clamp inside the chart's edges, and never cover another caption
  or another trade's dot (they flip sides or are dropped). `tradeCaptions` in `src/lib/prices.ts`
  picks and words them.
- The company chart also has a dotted rule at the period's opening price, a crosshair with a date
  label while scrubbing (captions hide), and, while the price is live, a breathing end dot.
- The biggest-buy cards on Home and the sign-in illustration use the same captions.
- Lines and fills run edge to edge. A dot on the first or last day slides along the line until it
  is clear of the edge rather than being cut in half. Caption pills keep the page gutter (20) on
  the full-bleed chart and the card padding (16) inside a card.

## Numbers and small charts

- **Price moves** are a triangle and a size: "▲ 1.24%", "▼ 0.76%". Two decimals for a stock's
  move. **Dollar amounts** carry a sign instead: "+$3.0M", "−$450K". **Fundamentals and EPS
  surprise** are signed with one decimal ("Revenue +11.5%", "Beat +9.5%"). Always a true minus.
- Sparklines in list rows and watchlist tiles are neutral grey-blue: the number beside them
  carries the direction and may describe a different window than the line. Only a chart whose
  own window is the headline (the company chart, the biggest-buy card, the index strip) is
  coloured by its direction.
- Bar charts write their values out (revenue above the bars, profit or loss under the period, EPS
  above each quarter), and a legend names only what is drawn.
- The index strip leads with the move; the price under it is the tracking fund's and is labelled
  with its symbol (SPY, QQQ, DIA).

## Motion and touch

- **Press:** cards, tiles, chips, buttons and icon buttons sink slightly and dim, then spring back
  (`Touchable`). Full-width rows change fill instead.
- **Selection:** segmented thumbs, the range pill and the tab marker slide on one spring.
- **Chart:** the company price line draws in from the left (700ms, exponential ease-out) when the
  data or range changes, then dots and captions fade in.
- **Loading:** skeletons breathe; the Live dot emits a slow ring.
- **Switches:** on iOS an ink thumb on a paper-white track when on; on Android and the web, where
  the thumb overhangs the track, a white thumb on a lighter track. Never mint.
- **Haptics** (`src/lib/haptics.ts`): a selection tick for tabs, segments, chips and chart scrub; a
  soft tap for buttons; a success tap when a company is added to the watchlist.
- Reduce Motion: everything above lands instantly; presses only dim.

## Shapes

Logos and monograms are circles. Cards 24pt radius, tiles 20, inputs 16, value pills 8; chips,
buttons, caption pills and the range pill are fully round. Charts: 2pt lines, round caps, a soft
vertical gradient under the line.

## Brand

The mark is a price line with one captioned dot: paper-white line, mint dot and caption, on the
ink field. `assets/icon.png`, `adaptive-icon.png`, `splash-icon.png`, `favicon.png` and the in-app
`mark.png` are all exported from the same drawing.

## Do's and Don'ts

- Do hide a section that has no data; don't show an empty box or a dash in a hero slot.
- Do keep money in the display face and words in the platform face.
- Do use the control hierarchy above; don't stack two rows that look like tabs.
- Don't outline cards; don't put a card inside a card.
- Don't add scores, ratings, gauges or labels like Bullish / Strong: removed on purpose.
- Don't use coloured left borders, gradient text, glows, emoji icons or glass effects.
- Don't colour a button, link, tab or switch mint: mint is money, white is interactive.
