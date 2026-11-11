---
name: InsiderPulse
description: Graphite finance app. One hero number and one glowing line per screen, logos as app-icon tiles, flat rows, borderless cards, white controls, green and red only for money.
colors:
  background: "#0B0C0F"
  surface: "#16181D"
  surface-raised: "#22252C"
  hairline: "rgba(255,255,255,0.07)"
  text: "#F5F5F7"
  text-secondary: "#A4A7AE"
  text-muted: "#8A8D94"
  text-faint: "#5E616A"
  primary: "#F5F5F7"
  on-primary: "#0B0C0F"
  green: "#30D158"
  green-muted: "rgba(48,209,88,0.12)"
  red: "#FF453A"
  red-muted: "rgba(255,69,58,0.12)"
  yellow: "#FFD60A"
typography:
  hero: { fontFamily: "SF Pro / Inter", fontSize: "44px", fontWeight: 700, lineHeight: 1.09, letterSpacing: "-0.032em" }
  title: { fontFamily: "SF Pro / Inter", fontSize: "34px", fontWeight: 700, lineHeight: 1.18, letterSpacing: "-0.026em" }
  heading: { fontFamily: "SF Pro / Inter", fontSize: "22px", fontWeight: 700, lineHeight: 1.23 }
  row-title: { fontFamily: "SF Pro / Inter", fontSize: "17px", fontWeight: 600, lineHeight: 1.29 }
  body: { fontFamily: "SF Pro / Inter", fontSize: "16px", fontWeight: 400, lineHeight: 1.38 }
  caption: { fontFamily: "SF Pro / Inter", fontSize: "14px", fontWeight: 400, lineHeight: 1.36 }
  micro: { fontFamily: "SF Pro / Inter", fontSize: "12px", fontWeight: 500, lineHeight: 1.33 }
rounded: { sm: "10px", md: "14px", lg: "20px", tile: "30% of size" }
spacing: { gutter: "20px", row: "68px", section: "36px" }
---

## Overview

InsiderPulse is an Operate surface: a retail investor on a phone wants the fact, fast. The craft bar
is Robinhood, Apple Stocks and Copilot Money. Every screen leads with one thing: a big number and a
line (Home, Company), or a list whose right column is the number that matters (Insiders, Earnings).
The signature is unchanged: **insider trades drawn as dots on the stock's price line**.

## Colors

- The page is graphite. Cards are one step lighter and have **no outline**; hairlines only separate
  rows inside a list. A third step (`surface-raised`) is for things on a card: the segmented thumb,
  the form tag, a quote.
- White (`primary`) is the only interactive colour: buttons, the active tab, links, the tab underline.
- Green and red mean money moving: amounts, changes, chart lines, trade dots, beat / miss. They sit
  as text, as a line, or as a 12% tint behind a change chip. Never on a button, link or heading.
- Yellow marks warnings only (new risk factors). There is no brand accent.
- Dark only.

## Typography

SF Pro on iOS, Inter elsewhere; weights 400 / 500 / 600 / 700. Steps are far apart on purpose:
44 hero price, 34 screen title, 22 section heading, 17 row title, 16 body, 14 secondary, 12 micro.
Numbers are tabular wherever they sit in a column or update live. No eyebrow labels above headings.

## Layout

20pt gutters. Sections are 36pt apart with the heading 12pt above its content. Rows are 68pt with a
44pt logo tile, a 17pt title over a 14pt secondary line (a third 12pt line only when it carries
information), an optional 56pt sparkline, and a right column of number over caption. Dividers are
inset to the text edge. Cards are for featured things only (insider-buy cards, key stats, the latest
filing, the next earnings date); never a card inside a card. Touch targets are at least 44pt.

## Charts

One look everywhere (`src/components/Charts.tsx`): a 2.25pt line through every close with soft
corners (monotone cubic, low tension, never overshooting a real high or low), a blurred glow under
it, a fill that fades out by two thirds of the height, a dot with a halo on the latest close, and a
dashed line at the range's first close. Insider trades are 5pt dots ringed in the page colour.
The line is green when the range ends higher than it began and red when lower. Sparklines are the
same line at 1.75pt without glow. On the web, sparklines draw on 2D canvases because a page allows
only a few WebGL canvases; the big chart stays on Skia.

## Components

- **TickerAvatar** — the logo filling a rounded tile (radius 30% of size) with a hairline inside
  edge; a muted monogram tile when there is no logo.
- **ChangeChip** — "▲ 1.24%" in green or red on a 12% tint, beside a hero price or on a card.
- **SegmentedControl** — "pills": the iOS segmented control (surface track, raised thumb, 14pt
  labels; `fill` for equal full-width segments). "tabs": text with a white underline for filters.
- **Market hero** (Home) — fund name, hero price, change chip, three-month change, a 168pt chart,
  and three selector tiles (S&P 500, Nasdaq 100, Dow 30) with their last-session change.
- **Insider-buy card** — logo, ticker, name, the amount at 34pt in green, who bought, a
  "since the buy" chip, and three months of price along the bottom edge with the buy marked.
- **Reporting tile** — a 60pt logo tile, ticker and day; a green ring means insiders bought in the
  30 days before, explained by one legend line under the row.
- **Key stats** (Company) — a two-column card: market cap, insiders net 12 months, 52-week high
  and low.
- **StockRow / TradeCard** — the one list row described under Layout.
- **Chip** — a quiet fact: small icon and 12.5pt semibold text in its colour, no box.
- **Skeleton** — surface-raised blocks shaped like the final content; never a spinner mid-content.
- **SettingsGroup / SettingsRow / SettingsSwitch / SettingsChoice** — inset grouped lists.

## Motion and touch

Rows and cards answer a press by stepping one surface lighter (or dimming to 70% for tiles).
A selection haptic fires on tab change, segment change, market switch and each step of a chart
scrub. Screens use the system push and sheet transitions; nothing custom fights them.

## Do's and Don'ts

- Do hide a section that has no data; never show an empty box or a dash in a hero slot.
- Do keep one chart style across the app.
- Do put time on the right under the number.
- Don't outline cards, colour a button green, or put a logo inside a white frame.
- Don't add scores, ratings, gauges or labels like Bullish / Strong — removed on purpose.
- Don't use coloured side borders, gradient text, emoji icons or glass effects.
