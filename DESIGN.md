---
name: InsiderPulse
description: Black, white and one green. A true-black page with content straight on it, one typeface (Geist) in medium weights, one big number per screen, thin chart lines, and insider trades captioned on the price line.
colors:
  background: "#000000"
  surface: "#111113"
  surface-raised: "#1C1C1F"
  border: "#26262A"
  border-strong: "#3A3A3F"
  text: "#FFFFFF"
  text-secondary: "#A1A1A6"
  text-muted: "#8E8E93"
  text-faint: "#55555A"
  tab-inactive: "#77777D"
  placeholder: "#86868B"
  primary: "#FFFFFF"
  on-primary: "#000000"
  buy: "#00C873"
  sell: "#FF5A3C"
  warning: "#FFC043"
  bar-neutral: "#5F5F66"
typography:
  hero:
    fontFamily: "Geist Medium"
    fontSize: "52px"
    lineHeight: "58px"
    letterSpacing: "-1.6px"
  display:
    fontFamily: "Geist SemiBold"
    fontSize: "34px"
    lineHeight: "40px"
    letterSpacing: "-1.1px"
  title:
    fontFamily: "Geist SemiBold"
    fontSize: "32px"
    lineHeight: "38px"
    letterSpacing: "-1px"
  heading:
    fontFamily: "Geist SemiBold"
    fontSize: "22px"
    lineHeight: "28px"
    letterSpacing: "-0.5px"
  row-title:
    fontFamily: "Geist SemiBold"
    fontSize: "17px"
    lineHeight: "22px"
  figure:
    fontFamily: "Geist Medium"
    fontSize: "17px"
    lineHeight: "22px"
  body:
    fontFamily: "Geist Regular"
    fontSize: "16px"
    lineHeight: "23px"
  caption:
    fontFamily: "Geist Regular"
    fontSize: "14px"
    lineHeight: "19px"
  micro:
    fontFamily: "Geist Regular"
    fontSize: "13px"
    lineHeight: "17px"
rounded:
  sm: "8px"
  md: "14px"
  lg: "20px"
  pill: "999px"
spacing:
  gutter: "24px"
  section: "40px above a heading"
  row: "72px tall, 14px vertical padding"
motion:
  fast: "180ms"
  chart: "700ms, exponential ease-out"
  spring: "damping 28, stiffness 420, mass 0.6 (no bounce)"
components:
  avatar:
    shape: "circle, 42px in rows; logo on white, letters on #1C1C1F"
  row:
    minHeight: "72px"
    divider: "hairline #26262A from the text to the gutter"
  button:
    height: "56px"
    rounded: "{rounded.pill}"
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  chip:
    height: "36px"
    rounded: "{rounded.pill}"
    rest: "{colors.surface-raised} with white text"
    selected: "{colors.primary} with black text"
  tabs:
    typography: "17px SemiBold; current white, others #77777D"
    indicator: "2px white rule under the current tab, slides"
  caption-pill:
    height: "24px"
    backgroundColor: "{colors.surface-raised}"
    typography: "12px Medium, white"
  input:
    height: "56px"
    rounded: "{rounded.md}"
    backgroundColor: "{colors.surface-raised}"
---

## Overview

The bar is the simplest apps people already love: Robinhood, Uber, Airbnb, Tesla. What they share
is what this file asks for: a plain black (or white) page, one clean typeface, one focal thing per
screen, a great deal of space, and almost nothing boxed. InsiderPulse keeps one idea of its own on
top of that: **insider trades are dots on the price line, and the biggest are captioned**.

When a screen feels busy, the fix is to take something away, not to style it.

## Colors

- The page is true black. Content sits directly on it. `surface-raised` (#1C1C1F) is used for
  chips at rest, inputs, logo discs and skeletons; `surface` (#111113) for the rare raised group
  (a sheet, a quote box).
- White is the only interactive colour: buttons, the current tab, selected chips, the range pill,
  the switch-on track, links.
- Green = buying / up, red = selling / down. They colour amounts, price moves, chart lines and
  trade dots, and nothing else. Direction is always also carried by a sign, triangle or verb.
- Amber marks a new risk only. Risk severity and management tone are written in white and grey.
- Greys: `text-secondary` for second lines that should read easily, `text-muted` for captions,
  `text-faint` only for icons at rest and leaders (it is under 4.5:1).
- Dark only.

## Typography

One typeface, **Geist** (bundled in `assets/fonts`, OFL), on every platform. Big type is Medium
with tight tracking; row titles and headings are SemiBold; everything else is Regular. Nothing is
bold. The scale is 52 (the one big number on a screen), 34 / 32 (titles), 22 (sections), 17 (row
titles and values), 16 (body), 14 (second lines), 13 (small print). Numbers are tabular wherever
they line up or update.

## Layout

- 24pt gutter. 40pt above a section heading. Rows are 72pt with a 42pt logo.
- **No cards by default.** Lists are plain rows separated by a hairline that starts at the text.
  Sections are separated by space. A filled box is allowed only for something that is genuinely a
  container: a chip, an input, a quote, a day in the earnings strip.
- **One hero per screen.** Home: the week's biggest insider buy (amount, who, the stock's line
  with the buy marked). Company: the price and its chart. Every other screen: the list itself.
- Charts are full-bleed, edge to edge.
- Every tappable thing is at least 44pt tall.

## Controls

1. **Text tabs** switch what a screen shows (Live trades / Leaderboard, This week / Just reported,
   Risks / Positives / Numbers). The current tab is white with a short white rule that slides.
2. **Chips** filter the list under them. The selected chip is white.
3. **Range pills** on the chart: one white pill that slides.
4. A compact **segmented toggle** sits beside a section heading for a two-way switch.

Header actions are plain icons in 44pt targets; the account button is a disc with the user's
initial; the one primary action on a screen (add to watchlist) is a white disc.

## Charts

- One thin line (2pt, 1.5 in rows) on black, never smoothed: the line is the data. The big charts
  (company page, Home hero, story, welcome) carry a soft glow and a faint wash of the line's
  colour under it; sparklines in rows stay bare.
- **The chart is the product.** Dragging across the company chart is magnetic to insider trades:
  within a thumb's width the crosshair lands on the trade with a firmer tap, the dot grows, and
  the header shows who traded, how much, and what the stock has done since.
- The company page takes the stock's direction: the range pill is green or red with the line.
- The company chart has a dotted rule at the period's opening price, a crosshair with a date label
  while scrubbing, and, while the price is live, a breathing end dot.
- **Trade dots** have a ring of black. The two biggest trades in view get a caption ("CEO bought
  $10.0M"): white text on a dark pill, joined to the dot by a faint leader. Captions keep the page
  gutter, never cover another caption or dot, and hide while scrubbing.
- A dot on the first or last day slides along the line until it clears the edge.
- Sparklines in rows are grey: the number beside them carries the direction.
- On the web, sparklines draw on 2D canvases (a page allows only a few WebGL canvases).
- Bar charts write their values out and their legends name only what is drawn.

## Numbers

Price moves are a triangle and a size ("▲ 1.24%"). Dollar amounts carry a sign ("+$3.0M"). Revenue
changes and EPS surprise are signed with one decimal ("Revenue +11.5%", "Beat +9.5%"). Always a
true minus.

## Signature screens

- **Buy story.** Tapping Home's hero opens the trade full screen: a 68pt amount, who bought, a
  tall chart with the buy marked, what the stock did since, the trade's facts, Share and "View".
  Swipe sideways through the week's biggest buys.
- **Welcome.** Signed-out people land on three swipeable pages that show the product working,
  then choose "Get started" or "I already have an account".
- **Launch.** The mark settles in on black and the cover fades into the first screen.

## Motion and touch

Numbers roll to their value (`CountUp`) when they load or change. Home's sections rise in one
after another.

Tiles, chips and buttons sink slightly under the finger and spring back; full-width rows change
fill. Tab rules and the range pill slide. The company chart draws in from the left, then its dots
and captions fade in. Skeletons breathe. A selection tick for tabs, chips and chart scrub; a soft
tap for buttons; a success tap when a company is added to the watchlist. With Reduce Motion
everything lands instantly.

## Brand

The mark is a white price line with one green dot on black. `assets/icon.png`,
`adaptive-icon.png`, `splash-icon.png`, `favicon.png` and the in-app `mark.png` are exported from
the same drawing.

## Do's and Don'ts

- Do remove before you decorate.
- Do keep one big number per screen.
- Don't add a card, border, tinted background or icon to make something "pop". Glow and wash
  belong to the big charts only.
- Don't colour anything green or red that is not money moving.
- Don't add scores, ratings, gauges or labels like Bullish / Strong: removed on purpose.
- Don't introduce a second typeface or a bold weight.
