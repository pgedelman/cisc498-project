---
name: InsiderPulse
description: The Filing. An editorial finance app in two modes (warm near-black, warm paper). Serif headlines that say what happened, a quiet sans for controls, a monospaced face for every figure, one brass accent, and insider trades captioned on the price line.
colors:
  dark:
    background: "#0E0D0B (canvas)"
    surface: "#191714 (card)"
    surface-raised: "#26231E (raised)"
    surface-recessed: "#080706 (recessed)"
    shadow-card: "inset 0 1px 0 rgba(255,248,235,.055) (a line of light on the top edge)"
    logo-ring: "#2C2924 (the line colour, 1px inside every logo disc; the picture under it dimmed 5%)"
    holding-ramp: "#D9B26A to #6E675C by rank; rest #3A362F"
    border: "#2C2924"
    text: "#F3EFE7"
    text-secondary: "#B5AFA3"
    text-muted: "#958F85"
    accent: "#D9B26A"
    buy: "#5BC98F"
    sell: "#EE8466"
    warning: "#E9B44C"
  light:
    background: "#F5EEE2"
    surface: "#FFFCF5"
    surface-raised: "#E8E0D0"
    surface-recessed: "#ECE4D6"
    shadow-card: "0 0 0 .5px rgba(74,58,28,.07), 0 1px 1.5px rgba(74,58,28,.07), 0 10px 24px -8px rgba(74,58,28,.16)"
    logo-ring: "#DED5C3 (the line colour)"
    holding-ramp: "#6E4F0A to #8F877A by rank; rest #D6CEBF"
    border: "#DED5C3"
    text: "#1B1815"
    text-secondary: "#5E574D"
    text-muted: "#645C51"
    accent: "#7E5C0C"
    buy: "#1C6A4A"
    buy-highlight: "#CDEBD8"
    sell: "#A2462A"
    sell-highlight: "#FAE5DB"
    warning: "#7F5800"
typography:
  hero: "Instrument Serif 96/100, digits in cells 0.43em wide, -2 tracking on the rest (the price on a company page; the one size above the scale)"
  display: "Instrument Serif 34/38 (screen titles, Today's story; variants headline, display, title)"
  headline: "Instrument Serif 24/28 (section titles, lead sentences; variants lead, heading, story)"
  body: "Geist Regular 15/21; SemiBold for a row's first line (variants body; bodyStrong, subheading, rowTitle)"
  label: "Geist 13/18, muted; Medium for tags and chips (variants caption; label, tag)"
  small: "Geist Regular 12/16, muted (variant micro: a row's second line)"
  number: "Geist Mono Medium 15/21 (variant figure: amounts, prices, stats)"
  number-small: "Geist Mono Regular 13/18 (variant mono)"
  eyebrow: "Geist Mono Medium 12/16, +0.8 tracking, uppercase (data only: the masthead date, a Timeline day)"
  axis: "Geist Mono 11 (a chart's axis only)"
rounded:
  xs: "6px"
  sm: "8px"
  md: "14px (insets, inputs)"
  lg: "20px (cards)"
  sheet: "24px"
  pill: "999px"
spacing:
  gutter: "24px"
  section: "40px between sections (sectionGap); no rule above a heading"
  block: "16px between blocks inside a section (blockGap)"
  row: "two lines, one thing each, about 66px tall, 14px vertical padding (rowPad; a feed row: RowLines)"
motion:
  fast: "180ms"
  expand: "260ms (a row opening in place)"
  enter: "460ms fade up, 40ms between rows, first nine only"
  chart: "700ms, exponential ease-out"
  morph: "520ms, cubic ease in-out (the company chart bending from one range into the next)"
  welcome: "2600ms, one clock (the logo drawing itself on the first open)"
  glow: "900ms in, then a 5.2s breath between 72% and 100% (Today's market glow)"
  sheen: "900ms, cubic ease in-out, once (a notable row's entrance)"
  tick: "320ms roll, 220ms hold, 520ms fade (a live price changing)"
  odometer: "720ms a wheel, 45ms between wheels, cubic ease-out (a price or amount rolling in)"
  spring: "damping 28, stiffness 420, mass 0.6 (press, sliding indicators)"
  dot: "damping 24, stiffness 300, mass 0.7 (tab bar dot)"
  glyph: "the press spring, from 84% (the new tab's glyph settling in)"
  donut: "900ms, exponential ease-out (a fund's donut drawing itself round)"
  sheet: "damping 34, stiffness 330, mass 0.9; closes in 240ms; lets go at 28% of its height or 900pt/s"
  flight: "260 to 340ms (a company's logo, a member's portrait or a fund's logo travelling from the tapped row to the top of its page)"
  tab: "180ms cross-fade between tabs"
---

## Overview

InsiderPulse reads like a well-set financial page, not a dashboard. Every trade is a small story,
so the screens lead with a sentence ("A 10% owner just put $48.2 million into Coca-Cola.") and let
the numbers sit beside it in a monospaced face. One idea is the product's own: **insider trades are
dots on the price line, and the biggest are captioned**.

When a screen feels busy, the fix is to take something away, not to style it.

## Two modes, one design

Dark and light are the same layout, type and components with two palettes (`src/theme/index.ts`).
The app follows the phone by default; Settings › Appearance pins Auto, Dark or Light.

- `colors` reads the palette in use each time a colour is used, and every style sheet is wrapped in
  `themed(() => StyleSheet.create({...}))` so it is rebuilt per mode. Never read `colors` into a
  module-level constant: it would keep the mode the app started in.
- `App` keys the whole tree on the mode, so switching repaints every screen, and the navigator
  restores where the person was.

## Colors

- The page is a warm near-black in the brass family (dark, `#0E0D0B`: tinted, never pure
  black; each surface steps up a little warmer, `#191714`, `#26231E`) or warm cream paper
  (light, `#F5EEE2`). Content sits directly on it.
- **Layered surfaces** (`elevation` and `lift` in the theme). Four tints, defined once per
  mode, tell a box from the page. No box has an outline.
  - **recessed**: a well cut into the page. The empty buying-vs-selling chart, the backdrop
    of a share card's preview.
  - **canvas**: the page.
  - **card**: a panel standing on the page. Shelf tiles, the earnings headliners, settings
    groups, the stats panel on a company and an insider page, the figures under the Filings
    lead, a report's byline and figures rail, the three track-record windows, sheets, and the
    tab bar.
  - **raised**: something on a card or floating over the page. Chips at rest, inputs, logo
    discs, caption pills, skeletons, the import box inside the search sheet, the offline pill.
  - **Depth is felt, not seen.** **Dark:** each step up is a little lighter and catches a
    line of light along its top edge (an inset highlight of paper at about 5%, `shadow-card`),
    as if lit from above; it is never an outline, and nothing casts a shadow except what
    floats (the offline pill sits on a soft dark one). The tab bar's light runs along its top.
    **Light:** a card is the lightest thing on the page and is printed on it rather than
    floated: a faint half-point edge where it meets the paper, a crisp contact shadow and a
    wide, warm ambient one that never reaches far (`shadow-card`); the tab bar's falls
    upwards; the offline pill casts a slightly deeper one. Raised fills on paper are a tone
    darker than the page. All of it comes from `lift()`; no component writes its own shadow.
  - **Hairlines that stay** are dividers inside a list, not outlines: between rows, under a
    table's head, between a buy story's facts and above a sheet's actions. Sections, days in
    the calendar, a list's end and the page's closing line are told apart by space alone
    (see Layout, "Space, not rules"). Rings that carry meaning stay too (the focus ring of
    an input, the hollow "closed" dot, a Timeline node).
- **Every colour used for text holds 4.5:1 (WCAG AA) on all four steps, in both modes**, and
  on the tints text can sit on (a fresh row's green, a money colour on its own tint). The
  tests compute it from the tokens (`theme.test.ts`). To get there the paper palette was
  deepened: `text-muted` `#645C51` (5.7:1 on the page, 5.0:1 on a raised fill), brass
  `#7E5C0C` (5.3:1 on the page, 4.7:1 on a raised fill), green `#1C6A4A`, amber `#7F5800`
  (5.5:1), and tab labels at rest `#716A5E` (5.2:1 on the bar). Dark `text-muted` is `#958F85`
  (4.9:1 on a raised fill) and tab labels at rest `#888379` (4.7:1 on the bar). Only `textFaint` is under 4.5:1, on purpose: it is for marks (chevrons,
  leaders, sparklines), never for text.
- **Ink** (the text colour) is the interactive colour: buttons, selected chips, the range pill.
- **Brass** is the one accent and marks things that are not money: a lead's kicker, the current
  tab's dot, the tab underline, the watchlist star.
- Green = buying / up, red = selling / down. They colour amounts, price moves, chart lines and
  trade dots, and nothing else. Direction is always also carried by a sign or a verb.
- **One colour per row.** Green or red appears once in a list row, on the amount or percent
  that matters ("−$330K", "+$16.7M", "Revenue +18.8%": only the "+18.8%"). Everything else in
  the row is ink or muted grey, labels included: "Growing", "Shrinking", "More risk", "Rare",
  "Activist", "2 missed" and "7 new risks" are plain muted words, never coloured, never on a
  tint. One exception: "7 insiders bought $5.6M" under an earnings row stays green, as it is
  insiders buying. A lead's sentence may still colour its key number; a shelf tile colours its
  amount only. No highlighter, tint or box behind a number, ever (the earnings calendar's tiles
  no longer sit on a beat or miss tint; the transaction badge has no fill).
- **Green and red are softened to read as premium, not as an alarm** (Nov 2026): the green
  `#5BC98F` in dark (9.4:1 on the page, 7.6:1 on a raised fill) and a deep `#1C6A4A` on paper
  (5.7:1 on the page, 5.0:1 on a raised fill); the red a soft coral `#EE8466` in dark (7.5:1 on
  the page, 6.1:1 on a raised fill) and a burnt `#A2462A` on paper (5.3:1 on the page, 6.0:1 on
  a card, 4.6:1 on its own tint). Tests hold every one to 4.5:1 for text on every step.
- **Red is for a sale someone chose to make, and for a price that fell.** A routine sale is
  never red: its amount is the secondary grey, its headline is grey, it has no dot on a
  chart, and in Buying vs. selling it is the neutral bar. A sale is routine when the filing
  itself says so (`routineSale` and `tradeTone` in `src/lib/signal.ts`, with tests):
  - sold under a 10b5-1 plan set up in advance (`is_10b5_1`);
  - sold to pay the tax on vested shares (`is_sell_to_cover`);
  - sold shares that had just come from exercising options (`is_option_sale`);
  - shares the company withheld for tax (Form 4 code F);
  - a row whose filed price is implausible (`price_suspect`), or one read by the first
    parser, which did not record these flags (`parser_version` under 2): neither can be
    shown to be a choice, so neither is red.
  Everything else coded S is an open-market sale and stays red. It is the same rule as the
  database's `signal_direction`, so lists, charts, leads and the Timeline agree.
- The key number in a headline is marked by its colour alone, in both themes: green for money in,
  red for money out, amber for a new risk. Never a highlighter stroke, tint or box behind the words.
  A sale is marked the same way in red, and a count of new risks in amber.
- Amber marks a new risk only.
- **Sector colours** (`sectorColor` in the theme) are the one categorical palette: eleven
  identity colours for the slices of a fund's donut in its Sectors view and their swatches in
  its key and the holdings list, and nowhere else. Related sectors share a hue in two depths (the two consumer
  sectors, energy and materials, health care and utilities, technology and industrials,
  financials and real estate), "Funds & other" is a neutral, and "Unclassified" has no
  colour: it is drawn hollow. They are never text and never the only cue: each sector is
  named beside its share. Every one holds 3:1 on the page and on a card in both modes
  (`funds.test.ts`).
  Eleven hues cannot all be told apart by every reader, which is why the name is always
  there. None of them is the money green, the red or the brass.

## Typography

Three typefaces, each with one job (bundled in `assets/fonts`, all OFL):

- **Instrument Serif** for anything that is read as a sentence or a title: Home's story, screen
  titles, section headings, the company price, headline rows.
- **Geist** for running text, names and controls. Regular, Medium and SemiBold; nothing is bold.
- **Geist Mono** for every figure, ticker and data date, so numbers line up and update without
  shifting. Labels that are words are Geist, sentence case (see Layout, "Words in Geist, data
  in mono").

### The type scale

Five roles and the figures (`typeScale` in the theme). Every size in the app is one of these;
nothing sits between them (no 10, 11.5, 13.5, 14, 16 or 22).

- **Set tight at display sizes.** Display 34 at -0.7, Headline 24 at -0.2; the hero numbers
  tighter still (the price -2, the buy story's amount -1.6, the Watchlist's day -1.5, Today's
  cover figure -2.5% of its size).
- **Tabular figures everywhere.** Geist Mono is tabular by nature; every Geist role also sets
  `fontVariant: tabular-nums`, so a count or a date in running text lines up with the row above.

| Role | Face | Size / line | Used for |
|---|---|---|---|
| Display | Instrument Serif | 34/38 | a screen's title and the hero lead (Today's story) |
| Headline | Instrument Serif | 24/28 | section titles, a lead's sentence, a tile's amount |
| Body | Geist (SemiBold for a row's first line) | 15/21 | running text, bylines, a row's first line ("PKG · CEO sold", the ticker in Geist, never the serif) |
| Label | Geist, muted | 13/18 | captions, chips, tabs' small labels, day headings |
| Small | Geist, muted | 12/16 | a row's second line, footnotes |
| Numbers | Geist Mono | 15, and 13 for small figures | amounts, prices, moves |

- **The exceptions** are a page's one hero number: the company price (96, `HERO`), the
  figure on Today's cover (sized from the width) and the buy story's amount (76). A chart's
  axis may stay at 11.
- **The old variant names still work** and are drawn in a role (`roleOf` in `AppText.tsx`):
  headline, display and title are Display; lead, heading and story are Headline; rowTitle,
  subheading and bodyStrong are Body in SemiBold; body is Body; caption is Label; label and
  tag are Label in Medium; micro is Small; figure is Numbers; mono is the small figure;
  eyebrow is Small in mono small caps.
- A mono figure inside a Geist line (`MetaLine`) takes the line's own size.
- `typeScale.test.ts` holds the variants and the list and control files to the scale.

### The price

The price on a company page is the largest thing in the app: Instrument Serif at 96/100
(`HERO` in `AppText.tsx`), set tight.

- **Digits of one width.** Instrument Serif has no tabular figures: its 1 is 0.25em wide and
  its 0 0.46em, so a live price would change width on every tick. Each digit is centred in a
  cell 0.43em wide (a hair under the widest digit, which keeps the number tight without two
  zeros touching); "$", the point and commas keep their own width with -2 tracking. The cell
  grows with the phone's text size, like the digit in it.
- **Never cut.** "$4,238.57" fits a 390pt screen at full size. Anything wider (a longer price,
  a 320pt screen) shrinks the type until the whole number fits on its line; it is never
  truncated and never wraps.
- **The move beneath it** is Geist Mono Medium 15 in green or red ("+$2.08  +5.72%"), then
  the quiet note in Geist ("Past 3M", "Today", "At close") and, at the right, the Live or
  market pill. When the line is too narrow for all three (a small phone), the note or the
  pill moves to a second line whole.
- The skeleton's price block takes the same 100pt, so nothing moves when the price arrives.

## Layout

- 24pt gutter. Rows have a 42pt logo disc and are separated by a hairline that runs gutter to
  gutter.
- **Spacing tokens** (theme): `sectionGap` 40 between one section and the next (above its
  heading, above a list's end, above the page's foot, settings groups included); `blockGap` 16
  between blocks inside a section (a lead and its updated line, a day label above its rows, a
  day in the calendar sheet); `rowPad` 14 above and below a row's text. Screens use the
  tokens, not their own numbers.
- **Space, not rules.** Sections are told apart by `sectionGap` of whitespace, never a line
  across the page, and a list's end and the page's foot sit on space too. The thin divider is kept
  only between list rows. Today passes `rule={false}` to `SectionHeader`; the rule remains its
  default only until the detail pages (company, fund, insider, member, report) move too.
- **One row = three things: who, what, how much.** A row tries to say one thing. It has a logo,
  then two lines (`RowLines` and `feedRow` in `ui.tsx`), `rowPad` above and below:
  - **Line 1:** who and what in Body SemiBold, the ticker first ("PKG · CEO sold"), and at the
    right how much in Geist Mono, the row's one colour ("−$330K"). One line, cut with an
    ellipsis; only a filing's headline may take two.
  - **Line 2:** a few facts in Small, muted, one line with an ellipsis ("Mark W Kowlzan · 0.3%
    of stake"). A name that opens a profile is its own link (44pt with its hit slop). A rare
    row opens this line with the plain grey word "Rare".
  - **No sparkline, no dot, no tags, no full sentence** on Trades, Top, Congress, Stakes or
    Funds rows. A row never repeats itself: the verb is said once (the stake reads "0.3% of
    stake", not "sold 0.3% of stake"), the ticker once, the count once (a cluster's count is in
    its words, not a badge on the logo).
  - The shapes, by list:
    - Trades: "PKG · CEO sold" … "−$330K" / "Mark W Kowlzan · 0.3% of stake".
    - Clusters: "STWD · 2 insiders bought" … "+$16.7M" / "Rare · CEO and director". Opened,
      it says "2 trades · Sep 24 to Sep 25" once above the trades.
    - Congress: "AAPL · Pete Sessions sold" … "$250K–$500K" / "R-TX · spouse · traded Oct 2 ·
      filed 25 days later". Groups: "David J. Taylor · 19 trades" … range / "9 buys, 10 sells ·
      R-OH".
    - Funds: "Coatue Management" … "$54.5B" / "Philippe Laffont · 73 positions".
    - Stakes: "SNES · Justin Lebeau" … "4.8%" / "Activist · amended · Tue".
    - Leaderboard: "1 · RSG · Republic Services" … "+$1.1B" / "1 insider · Nov 2".
    - Filings: "MSFT · More risk · headline" (the verdict a plain grey word) / "10-Q · Oct 28 ·
      Revenue +18.8% · 7 new risks", only the percent coloured.
    - Earnings: the ticker in bold Geist (never the company in the serif), "Apple · $3.2T ·
      After the close" muted under it, "$1.29" over a small "est." at the right, then one
      muted phrase: "Beat 2 of last 4" (no dots), with "· usually moves ±9%" for a big mover;
      "7 insiders bought $5.6M in the last 90 days" in green when insiders bought. A result has
      its one number coloured in mono ("143%" over "beat est.") and the facts in one muted line.
  - **What leaves a row is on the page it opens.** The company's name, the stock's line and
    the trade's date are on the company page; a fund's largest positions and its new and sold
    positions on the fund page; a stake's sentence on the filing's page; a Congress group's
    stocks and days in the trades it opens to; an earnings record in full on the company's
    earnings section. Everything is also in the row's spoken label.
- **Repeats are told once.** Insiders of one company trading together are one row
  (`ClusterRow`); a member's report of many trades is one row on Congress
  (`groupCongressFeed`); both open in place to every trade. Funds sit under a header per quarter
  ("Q3 2026 · as of Sep 30 · filed Nov 13 · 12 of 20 have filed"), and a fund row says a date
  only when its own differs.
- **Words, not codes, on a row.** A stake reads "Activist · amended · Tue", not "13D/A"; the
  codes are in the ⓘ sheet and the row's spoken label.
- **One row of controls above a list, at most.** A list screen's filters live in one
  `FilterMenu` that names the current choice ("Key trades ⌄", "Buys · Democrats ⌄"), never a
  row of chips. It shares a line with how fresh the list is (`ControlLine`: "Updated Nov 16,
  4 days ago" on the left, the menu on the right); with nothing to say about freshness the
  menu sits on that line alone, at the right, and the line keeps its height. Insiders: the
  five view tabs, then that line. Earnings puts This week / Just reported, the days and its
  filters in one row that scrolls sideways (`EarningsControlRow`). Insiders' five views are
  "Trades · Top · Congress · Funds · Stakes" so all fit a 390pt phone (a screen reader hears
  "Live trades" and "Leaderboard").
- **No sentence explains a screen.** Definitions and sources live in the screen's ⓘ sheet
  (`InfoButton`, on the title's line); the lead keeps its kicker, sentence and byline. Leads on
  Live trades, the Leaderboard, Congress and Funds carry no chart (the company page has it), so
  the first row sits near the top of the first screen. Today keeps its one disclaimer at the foot.
- **Tall rows hang from their first line.** A row of three lines or more (an Earnings row with its
  record line) puts its logo, and in a
  stock row its figures, level with the headline or ticker instead of in the middle of the
  row, as in a printed list. Two-line rows stay centred.
- **One logo frame.** Every company and fund logo disc carries a hairline ring inside its edge
  (`LogoRing`, `logo-ring`): logos arrive as white squares, full-bleed colour and bare marks,
  and the ring sets them all in one mount so a list of them reads as a set. See Logos and
  monograms.
- **No cards by default.** A filled box is allowed only for a hero item or a real container: a
  shelf tile on Today, a lead's figures, a chip, an input, a quote, a settings group. A list
  row, a rare row and a label never sit in a box or on a tint (the rare row's brass edge is
  gone; a shelf tile may keep it).
- **The card system** (`card` in the theme, `Card` and `cardStyle` in `ui.tsx`). There are two
  filled boxes and no others, both the card step with no border (on paper a card also casts
  the card shadow; an inset does not):
  - a **card** stands by itself: 20pt corners, 16pt padding. Today's tiles (Latest insider trades,
    Reporting this week), the Earnings headliners, the import box in Search, settings groups.
  - an **inset** sits in the flow of a page or inside a card: 14pt corners, 14pt padding. A
    quote from a filing, the note on a guest's Watchlist.
  - Cards in a shelf are 10pt apart. A share card is an image, not a card: it keeps its own
    drawing.
- **Corners** come from `radius`: 6 for a small tag (the form badge), 8 for a control inside a
  control, 14 for insets and inputs, 20 for cards, 24 for the top of every sheet, a pill for
  buttons and chips. No other values.
- **Rhythm.** Everything hangs off the 24pt gutter and the spacing tokens: `sectionGap` (40)
  above a section, `blockGap` (16) between blocks inside one, `rowPad` (14) above and below a
  row's text, 8 between a label and its line.
- **Words in Geist, data in mono** (the small-print rule). Small uppercase mono labels were
  everywhere and read as noise. Now:
  - **Geist Mono** is for figures, tickers and dates that are data: an amount, a price, a
    move, a share count, a ticker, a form as filed ("13D/A"), the day of a Timeline entry, a
    chart's axis, a quarter beside its value, the masthead's date, the tape. The small-caps
    `eyebrow` survives only there (and in tags that are one word by design: a filing's
    MORE RISK, a fund's PUT, a status pill's LIVE).
  - **Geist, sentence case** (`tag`: Geist Medium 13/17, muted) is for every label that is
    words: a section's aside ("Past year", "4 reporting"), a lead's kicker in brass ("Biggest
    recent buy · filed Sat"), the words of a chart's footer ("3 months", "since the buy"), the
    updated line ("Insider trades updated Nov 16, 3 days ago"), a list's day heading ("Mon,
    Nov 16"), a state's label ("Nothing yet"), Settings group titles, the end of a list
    ("You're all caught up"), the kind of a Timeline entry ("Insider") and of a watch note.
  - **A row's small line mixes them** (`MetaLine`): the ticker (and any figure) in mono, the
    rest in Geist, joined by " · " ("PKG · 2h", "AVGO · Nov 5 · filed 7 days later",
    "Activist · amended · Tue", "Insider buy · NVDA · 2h"). A move in a footer is a mono
    figure in its colour followed by its words in Geist ("−3.9% since the buy").
  - Lines that used to be one 16pt line of small caps keep 16pt, so nothing under them moves.
- **A row is cut, a lead wraps.** A list row's two lines each hold to one line and end in "…"
  when they do not fit (a filing's headline may take two); what is cut is in the row's spoken
  label and on the page it opens. A Timeline detail and a quote's source may run to two lines.
  A lead's brass label ("MSFT · 10-Q · Q1 2027 · FILED OCT 28"), the "UPDATED ..." line and
  the Funds quarter line wrap rather than end in "…" on a small phone.
- **One stats grid** (`StatCell` in `ui.tsx`): the fund, insider and member pages use it (the
  company page has its Key stats card, built the same way), a small label over a mono value, two to a row; the label may take two lines and the
  value shrinks a little, then wraps, so "On record since November 2026" is never cut.
- **No orphans.** The serif sentences (headline, lead, display, story) and lead bylines bind
  their last two words with a no-break space, so a line never ends in one short word
  (`bindLast` in `src/lib/format.ts`).
- **One hero per tab, everything under it quiet.** Home: the story of the day (headline, byline,
  the stock's line with the buy marked). Company: the price, then one sentence on what insiders
  did in the past year. Every other tab opens with one hero built the same way
  (`src/components/Lead.tsx`), top to bottom, in the same room (`leadBox`: 16 above, 12 below):
  - **one picture** (`LeadMark`), optional: a logo at 56pt, or a member's portrait at 72pt (a
    face needs the room), with what was traded as a 26pt badge on its lower right, cut out of
    the page by a 2pt ring of the page's colour;
  - **the kicker**: brass, Label role, sentence case ("Biggest recent sale · filed Fri");
  - **the sentence**: Headline role (`lead`, 24/28), its key number marked by colour alone;
  - **one supporting line**: Body in the secondary ink.
  Per tab: **Trades** the biggest recent trade with the company's logo; **Top** the #1 company
  with its logo; **Congress** the member's portrait, large, with the company on its corner;
  **Funds** the biggest move with the fund's logo and the company on its corner; **Stakes** the
  newest activist's stake (a 13D; `pickStakeLead`) with the company's logo and the filer's
  monogram on its corner; **Filings** the top report with the company's logo; **Earnings** one
  quiet row, no sentence (`EarningsSummary`): the five largest companies' logos overlapping,
  then the count in mono ("24 reports"; in Just reported "41 of 62 beat"); **Watchlist** the
  list's day as one big number (the average move, Instrument Serif 64, green or red, with
  "Average move of 5 stocks" under it and Reorder beside it), then the sentence.
  Every hero's skeleton takes the same room (`LeadSkeleton` with `mark` and `figure`), so
  nothing under it moves when it lands.
- Line charts are full-bleed, edge to edge; the one round chart, a fund's donut, is centred.
- Every tappable thing is at least 44pt tall.

## Screens

- **Today (Home).** A mono date line with, under it, one quiet line on the market ("Market
  open, closes in 2h 14m"; see Market hours), search and account, then the ticker tape (see
  The tape). When something
  is new at a watched company since the last visit, a strip sits above the story: a brass
  "Since you were last here" with how long ago, and one row of chips (logo, ticker,
  "CEO bought $1.0M", "New report, 1 new risk", "Beat expectations"), each opening the company
  or the report. It is absent on the first run and when nothing is new; the time of the last
  visit is kept on the phone (`src/lib/lastVisit.ts`), and a visit ends after half an hour
  away. Then the story of the day, swipeable through the week's biggest buys, with the
  company's logo beside its label. **It is set as a cover**: the sentence keeps reading straight
  through, but breaks into three lines, "The CEO just put" / "$14.7 million" / "into Starwood
  Property.", with the figure at cover size (up to 108pt, sized from the width so it never wraps;
  the word "million" stays at the headline's 40pt on the same baseline, both in green). Its chart is the **story chart** (`StoryChart`): the months before the
  buy in ink over a faint ink wash, the stretch since the buy in green or red for what the stock
  has done since, with its own fade; a dotted rule carries the buy's level to the right edge and
  a hairline drops from the dot; the latest close is a dot with a halo when it stands clear of
  the buy. Under it, "−3.9% SINCE THE BUY" with "S&P 500 −0.4%" beneath (the result so far by the
  insider-results rule: from the price paid, against SPY over the same days). Moving between
  stories, the words travel a little ahead of the page and fade out by two thirds of the way,
  so the chart carries the turn (none with Reduce Motion). Under the byline, one line on how the purchase
  compares with what the insider already held ("It added 8% to their stake, now 9,850,000
  shares."), from the filing's own share counts; tapping opens the full-screen buy story.
  The Watchlist shelf follows the order and pins set on the Watchlist tab. Then
  shelves, alternating tiles and rows so the page does not read as one long list: Latest
  insider trades (tiles: the newest key trades, the amount in the serif, who, and in words
  what they did, "CEO · sold", so colour is never the only cue; it was called "Notable
  trades", which the rare brass "notable" marker made ambiguous), Watchlist (rows), Reporting
  this week (tiles in date order, like a calendar, insider buying first within a day: logo
  and ticker, the day in the serif as "Today", "Tomorrow" or "Mon", when and how big, the EPS
  estimate, and a green "2 insider buys" (purchases, not people) when insiders bought in the
  30 days before; up to eight, swiped sideways), New filings (rows) and Just reported (rows).
  Every section's action is "See all". The chart under a lead ends "+13.7% SINCE THE BUY"
  ("since the sale" for a sale), never a bare "since". Every company on Today carries its
  logo: the story, the chips, both tile shelves, every row and the tape. The page ends with a
  hairline, the mark beside "INSIDERPULSE" and one line: "From SEC filings and market data.
  For education and analysis, not investment advice."
- **Company.** Mono ticker in the bar; **the cover**, kept short: a masthead with the logo at
  48pt, the name in the heading serif (two lines at most, never cut) and, under it, the ticker
  (mono) and the industry (never the legal name again); behind the top of the page a quiet
  light in the tone of the insiders' year (green when open-market buying outweighed selling,
  red the other way, none when even or unknown; see The light behind the top of a page). The
  page does not explain the light in a sentence: its meaning is in the Key stats ⓘ. Then the
  serif price, **the page's one star** (a 2-second read: the price, its move, the chart), the
  mono change and **one lead sentence**, a step below the price: Body 15/21 in the secondary
  grey with its one figure in mono and in green or red ("Insiders bought $16.7M of Starwood
  Property in the past year and sold nothing."; replaced by the trade's details while
  scrubbing the chart); the chart and its range pills. The chart has
  **no legend row and no "Drag to read" hint**: its dots carry their own captions, past
  earnings reports are small brass "E" marks under the line, and the chart's accessibility
  label says how to read and measure it. Only the moving averages keep a key ("50-day
  average", "200-day average", in the label size), and only while they are drawn (1Y and 2Y).
  Then the Key stats card (see Key stats) and **the Timeline, the page's one story**.
  - **Space, not rules.** The company page, its section pages and the detail pages (fund,
    report, insider, member, stake, watchlist) set sections apart by space: `sectionGap` (40)
    between sections, `blockGap` (16) inside one, `rowPad` (14) above and below a row's words
    (`DetailSection.tsx`, local until the theme has tokens of those names). A section heading
    there (`DetailHeader`) has no rule above it; thin dividers stay only between list rows.
    The Key stats card stays a card; no other box on these pages has a fill unless it is an
    input, a quote or the hero.
  - **Colour once per row.** Green or red falls on the amount or percent that matters, not
    on a label: "Insider", "Earnings", "Positive", "N insiders bought" are neutral or brass,
    "revenue +12%" colours the figure only. "Sold all" and "New" on a fund's position rows
    keep their colour (they are the change itself); Timeline dots keep theirs.
  - **Timeline.** The past year's open-market trades (one entry per day and direction),
    earnings and the latest filing, newest first, with the next earnings date leading: a rule
    down the left with a green or red dot where money moved and a ring otherwise, the day and a
    brass tag, a serif line ("The CEO bought $1.0M") and a quiet detail. Six show; the rest
    open in place. An entry opens what it refers to: the Form 4 on EDGAR, the report, or the
    section's own page. It uses only what the page already loads (`src/lib/timeline.ts`).
  - **Summary rows** (`CompanySummaries`, `src/lib/companySummary.ts`). Under the Timeline,
    every other section is **one row**, a single line that says what is inside and opens it,
    with a chevron: "Insider trades · 12 · net +$5.2M" (the net in green or red),
    "Earnings · beat 4 of last 4" (or "reports in 5 days"), "Latest filing · 10-Q · 2 new
    risks" (amber; or the revenue change), "Held by funds · 3 funds", "5% holders · 2
    holders", "Congress trades · 4 members · 9 trades". Figures are mono; nothing sits on a
    tint. Each row is 56pt and holds its place with a skeleton while its data loads, so
    nothing under it moves; a row that failed says "couldn't load, tap to retry". Held by
    funds, 5% holders and Congress trades are absent while loading, when they failed and
    while the backend does not have them, as before. **Empty sections have no row**: one
    quiet line names them all ("No fund holdings or Congress trades on record.").
  - **Opened from an alert**, the row of the trade's or the report's section is marked with a
    brass rule down its edge and scrolled into view; the trade is marked again on its page.
  - **Section pages** (`CompanySectionScreen`, pushed; "AAPL · Insider trades" in the bar)
    hold everything the sections had on the page, with pull to refresh:
    - **Insider trades**: **Buying vs. selling** first (the monthly bars with $ Value |
      Trades beside the heading), then the trades with Buys & sells | All filings, eight and
      "See all (N)"; touch and hold a row to share it; the name opens the insider; a row
      opens the Form 4. A trade an alert pointed at is never hidden behind "See all".
    - **Earnings**: a brass "NEXT REPORT" over "Reports in 2 days" in the heading serif, "Thu,
      Nov 19 · after the close" under it, and the EPS and revenue estimates; then "Usually
      moves ±9% after reports" in the story size with a line saying it is the average move
      from daily closes, history and not a forecast (with fewer than three dated reports:
      "Moved −6.2% after its last report" and that there are too few to say what is usual);
      then the record ("Beat estimates 7 of last 8 · 1 missed", beats in green here), the
      legend in words ("○ Estimate  ● Actual, beat") and a dot chart of up to eight quarters
      and the next. Screen readers hear the chart as one summary sentence.
    - **Held by funds**: one sentence ("Three of the funds the app follows hold it: ..."),
      then each fund with its logo, the stock's weight in its portfolio, the value, the change
      in share count and the two dates; a fund that sold out comes last; a row opens the fund.
    - **5% holders** and **Congress trades** as described with Stakes and Congress; eight rows
      and "See all (N)".
    - The **latest filing**'s row opens the report itself.
- **Welcome (first open).** Before anyone has an account or has said they do not want one, the
  app opens on a cover in the page colour (`WelcomeCover`, `LogoReveal`). The Keyhole P draws
  its own outline and fills with ink; a pulse (a heartbeat on a level line, in the logo's
  green) crosses the screen behind the P and shows through the keyhole; as it passes, the
  green dot lights, lets go of one ring, and light blooms out behind the mark and settles to
  a faint glow; "InsiderPulse" and one serif line rise in under it, then the three ways on:
  **Sign up** (ink pill), **Log in** (raised pill) and "Continue without signing up" (a text
  button, 48pt), with one line of small print. 2.6 seconds on one clock, all on the UI
  thread; a tap on the logo skips to the end; afterwards the dot sends out a quiet ring
  every few seconds. With Reduce Motion the finished logo and the buttons are simply there.
  - **Once.** Any answer is remembered on the phone; someone signed in never sees it.
    Settings › "Sign up or log in" opens it again, with a close button.
  - **A cover, not a screen.** The app loads underneath (hidden from screen readers and from
    touch), so a link that opened the app is not lost and Today is ready when the cover
    clears. Today's first-run sheet waits until the cover is gone and Today is in front.
  - The launch cover (the mark settling on the page colour) is not played on an open that
    starts on the welcome: the logo arriving is the hand-off.
- **Insiders.** The title with its ⓘ, text tabs with a brass underline, then one line: the
  live status as a small dot (green while live) before "Updated …" when the feed is old, or
  before "Live" while it is fresh, and the filter menu (Key trades, Buys, Sells, $1M+, All
  filings) at its right. Then the lead: the biggest open-market trade among the latest filings in the current filter,
  sales included ("A 10% owner sold $45.8 million of Talos Energy."), with the stock's three
  months and the trade marked "Sold here". Under it, small-caps day labels and rows written as
  headlines ("Caterpillar director buys", on two lines when the company's name needs them,
  never cut) with who and their stake change, the amount and the ticker, with the time only
  when it was filed within the day ("CAT · 2H"): the day is the heading above. Each row carries the stock's last three months as a small grey line under
  the amount with the trade as a green or red dot, so a buy on a dip or a sale at a peak shows
  at a glance; lines load as rows come into view, and a trade older than the line has no dot.
  When two or more insiders of one company trade the same way within four days (among the
  rows loaded), they are one row ("Three Accenture insiders buy", the total, a count on the
  logo, every trade as a dot) that opens in place to the individual trades, each the usual
  row (`src/lib/clusters.ts`, `ClusterRow`). The Leaderboard leads with the company at the top ("One insider put
  $1.2 billion into Republic Services."), who is next, and its line with the last trade marked.
  - **Congress** is the tab's third view, beside Live trades and Leaderboard: the stock trades
    members of the House report (`CongressScreen`). Everything about Congress lives in this
    tab; no other tab carries it. One filter menu whose three groups combine (Direction: All
    trades, Buys, Sells · Party: All parties, Democrats, Republicans · Size: Any amount, $15K+,
    $100K+, $1M+; see Controls), its button naming what is set ("All", "Buys · Democrats"),
    then the lead: the trade in the highest
    range among the reports of the past 30 days ("Nancy Pelosi's spouse bought $1 million to
    $5 million of Bloom Energy."), a byline with party, seat, the day of the trade and how long
    the report took, and the stock's three months with the trade marked. Under it, day labels
    by the day the report was filed ("FILED THU, NOV 12"); the lead opens with the member's
    portrait at 72pt, the company's logo on its corner (`LeadMark`). Rows lead with the member's portrait,
    the company's logo as a 22pt badge on its lower right, then: a serif headline ("Taylor
    buys Broadcom") with the range in green or red ("$1K–$15K"), the member's name as a link
    with "R-OH" and whose account it was when not their own ("spouse") (the small face that
    used to sit before the name is now the row's portrait), the stock's small
    line with the trade as a dot, and a mono line of its own: ticker, the day of the trade,
    "FILED 7 DAYS LATER". A row opens the company; the name opens the member.
    - **Amounts are ranges, always.** The law asks for a range ("$15,001 to $50,000"), so the
      app shows the range and never a figure inside it. Totals add the low ends and the high
      ends and are ranges too ("$3.4M–$9.8M"); a total with an open-ended range reads "At
      least $50M". Only a filer who wrote a dollar figure gets one. Wording and sums live in
      `src/lib/congress.ts`, with tests.
    - **Party is a letter, never a colour.** "D-CA", "R-OH" in the text grey. Green and red
      stay with money.
    - **Not switched on.** While the backend has no Congress tables the view is one state:
      "NOT SWITCHED ON YET / Congress trades aren't switched on yet." No filter, no sample rows.
    - The info button sits at the right end of the title's line; the live status is the dot
      on the line of controls under the tabs.
  - **Funds** is the tab's fourth view: what a short list of large, concentrated investment
    firms report each quarter on SEC Form 13F (`FundsScreen`). A sort menu orders it (Largest,
    Most changed). A small-caps line says where the quarter stands ("FORM 13F · 9 OF 27 HAVE
    FILED Q3 2026 · THE REST SHOW THE QUARTER BEFORE"), then the lead: the largest single move
    among the funds that have filed the newest quarter ("Northgate Capital opened a $4.2
    billion position in Apple."), with the firm's logo at 56pt and the company's logo on its corner when the app covers it
    (`LeadMark`), who runs it and the two dates. Rows:
    the firm's logo, its name in the serif and its reported value; who runs it and how many
    positions; the quarter in a few words ("Opened 2, sold out of 1 · biggest new Apple") with
    its three largest positions as overlapping logos with "top three 50%" under them in the mono
    face; the firm's logo sits in a thin ring (`MiniDonut`) whose slices are those three
    positions' weights in the fund page's holding ramp (brass for the largest) and the rest in
    the faintest grey, a thumbnail of the fund's own donut; and a mono line of its own, "AS OF SEP
    30 · FILED NOV 13". A row opens the fund.
    - **Never live.** A 13F is a quarter-end snapshot filed up to 45 days later. Every funds
      screen carries the day the holdings are from and the day they were filed, a fund's page
      also says how old that is ("A SNAPSHOT, 46 DAYS OLD"), and no figure is worded as now.
      Wording and dates live in `src/lib/funds.ts`, with tests.
    - **Options are apart.** Puts and calls are listed with the value of the shares under
      them, so they sit in their own group with a brass PUT or CALL and are in no total, no
      weight and no chart.
    - **A change is a share count.** "+12%", "−40%", "New", "Sold all": green for buying, the
      app's red for selling, always with the sign or the word. A position's value also moves
      with the price, so value alone is never called buying.
    - **Not switched on.** While the backend has no funds tables the view is one state:
      "NOT SWITCHED ON YET / Fund holdings aren't switched on yet."
  - **Stakes** is the tab's fifth view (`StakesScreen`, `src/lib/stakes.ts`): every Schedule
    13D and 13G filed about a company the app has, newest first, with a filter menu: All stakes,
    Activist (13D), Passive (13G). A fifth view and not a part of Funds, because it reads like
    Live trades and Congress (who did what, when) while Funds is a list of firms, and a 13D
    filer is often not one of the funds followed. The tabs scroll sideways when they do not fit
    (five on a small phone, large text) and bring the selected one into view, so none is ever
    cut off. A row: the filer's serif monogram, one sentence in the row-title serif ("Elliott
    Investment Management took a 5.2% stake in LUV", "... now holds 10.2% of LUV", "... is now
    below 5% of LUV (4.9%)"), a mono line "ACTIVIST (13D) · 13D/A · FILED APR 3" (brass for
    13D), and the company's logo at the end. While the backend has no stakes table the view is
    one state: "NOT SWITCHED ON YET / 5% stakes aren't switched on yet."
  - **A stake** (pushed from Stakes, a company's 5% holders, search or the Inbox; "5% STAKE" in
    the bar). The filer's monogram joined to the company's logo (`PairMark`), a brass label
    ("SCHEDULE 13D/A · AMENDMENT 14 · FILED APR 3, 2026"), the sentence in the lead serif, a
    short label under it ("Activist · 13D" in brass, "Passive · 13G") with an ⓘ that says what
    13D and 13G mean, the stats grid, plain on the page (of the class, shares, event; the filed
    day is in the brass label, so it is not said again; "Not read" where the filing could not
    be read), for a 13D the **Purpose**: a pull-quote of Item 4
    (a brass mark, the filer's first point in the story serif, "Elliott, Item 4 of the filing"
    after a short brass rule) with the legal frame taken off ("Item 4 of the Original Schedule
    13D is hereby amended...", "incorporated herein by reference", headings, reserving every
    right), the sentences word for word and never summarised, a first sentence that runs on
    cut at a clause with "…" (`purposeQuote`, tested on the real filings in
    `fixtures/stakes`); the whole text opens in place under "Read the full filing text". Then
    every reporting person with their stake,
    the company, "Read the filing" on EDGAR, and the filer's other stakes.
  - **5% holders** of a company (its own page, behind the company's summary row): each
    filer's latest 13D or 13G about the company, largest stake first, leaving out those whose
    latest filing is below 5%; eight, then "See all (N)". The company page has no row for it
    when there is nobody, or while stakes are not switched on.
- **Fund** (pushed from the Funds view, a company's Held by funds, or search). A mono "FUND ·
  13F" in the bar with the info button; the firm's logo, its name in the serif, who runs it
  and one line on what it is; in brass "HOLDINGS AS OF SEP 30, 2026 · FILED NOV 14" and under
  it how old that is; one sentence in the story size ("Reported $305.7 billion in 17
  positions. The ten largest are 90% of it."); chips for the quarters on record, newest
  first. Then:
  - **Portfolio**: one donut with a Holdings | Sectors toggle beside the heading (see Charts):
    the eight largest positions and everything else, or the sectors with the small ones as
    "Other"; the centre says the total and the count, a touched slice its name, share and
    value. By position there is **no list under the ring** (All holdings below lists every
    position by weight): a touched slice gets one row under it that names it and opens its
    company. By sector the key in words stays, and a sector filters the list below.
  - **The figures**: a plain two-column grid on the page, no card (the portfolio is the hero),
    a section's space under the portfolio: reported value, positions, the largest position,
    the largest five and ten as shares of the value, how much of last quarter was kept,
    options listed, filed; how concentrated the fund is lives here, not in bars of its own, so the donut
    sits whole on the first screen of a 390x844 phone (it was below the fold). While the
    holdings load, a faint ring of the same size keeps its room.
  - **Reported value**: the app's line over the quarters on record with the quarter on
    screen as a dot, and "Value at each quarter's end. Not a return." (the rest is in the ⓘ).
  - **This quarter**: against the quarter before, in four small-caps groups (New positions,
    Sold out of, Added to, Reduced), three rows each and "See all (N)" opening the rest in place.
    A row is the holding's two lines with its change (green or red: it is the change itself)
    over its weight on the right; the weight is not said again in words ("· 3.4% of
    portfolio"). A position sold out of shows "Sold all" over what it was worth. With no
    earlier quarter on record it says so and claims nothing. That changes are share counts,
    and that a split can look like a trade, is said in the ⓘ, not on the page.
  - **All holdings**: every long position, eight at first and "See all (N)" (a search or a
    sector shows every match), with a search field and three chips (Weight, Change, A to Z). A row is two lines: the ticker
    with the name after it in grey, then "Technology · 9.4M shares" (the count in mono); on the
    right the weight over the value, and the change as a small signed tag. No sector swatch on
    a row: sector colours are the Sectors view's. A holding whose own insiders bought on the
    open market in the last 90 days carries a brass "2 insiders bought in 90 days" (newest
    quarter only). A holding with no ticker is shown under its filed name,
    "Unclassified". **Options** follow under their own heading, then the links to the
    original filings on EDGAR and what a 13F leaves out.
  - A fund followed by name (ARK, Bridgewater) carries a brass "Followed by name" and a line
    saying why its list reads differently, on the page (no box).
- **Member of Congress** (pushed from a name in the Congress view, a company's Congress
  trades, or search). A mono "CONGRESS" in the bar; the name in the serif; "Democrat ·
  California's 11th district"; one sentence in the story size with its counts marked
  ("Reported eight stock buys and eight sales. Typically files 24 days after trading."). A
  plain two-column grid (no card) of what the sentence does not say: the stock buys and
  sales as ranges (their counts are the sentence's), how many were reported after the law's
  45 days, other assets (options, bonds, funds: listed, tagged, never counted as stock), the
  latest report, and the typical filing delay only when the sentence cannot say it ("Not
  known"). A side with nothing on it is the sentence's "no sales", not a "None" cell. **Most traded**: the usual stock rows with "1 buy · 1 sale · last Jan 16" and the
  total range, five at first and "See all (N)". **Original filings**: one row per report with
  the day, how many trades it holds and the Clerk's number, each opening the PDF; four, then
  "See all (N)". A report filed on paper is a
  scanned image: its row says so, and a note says its trades are not in the lists.
  **Every trade**: newest first, "Bought Apple", the day, the account, the delay, the range,
  and a tag for anything that is not a plain stock; eight, then "See all (N)" opens the rest
  in place (a member with 187 trades is not 187 rows deep). A trade dated after its own report (a
  typing slip in the filing) is shown as filed, with no delay.
- **Insider** (pushed from a name). A mono "INSIDER" in the bar; the name in the serif; where
  they file, one row per company with its logo ("Director at Salesforce"), each opening the
  company; then one sentence in the story size ("Bought five times since July 2026."; a spree
  counts once). A plain two-column grid (no card) of what the sentence does not say: how much
  the open-market buys came to (their count is the sentence's), the sales (how many, how
  much; with no buys the sentence counts the sales and the grid has their total), routine
  filings, and "on record since" unless it is the sentence's month. **Past year** (`ActivityCalendarView`,
  `src/lib/activityCalendar.ts`, with tests), only when they traded in **three or more
  different weeks** (one or two are said by the sentence above): one sentence ("Bought in three weeks and sold in
  one week over the past year."), then a calendar of the last 52 weeks, one rounded square a
  week, each month a column of the Mondays in it with its initial under it (the current month
  in ink): green for a week they bought on the open market, the app's red for a week they
  sold, split down the middle when both, an empty week in the raised tint; deeper for more
  money, in four steps (under $100K, $100K+, $1M+, $10M+). A key in words says what the
  colours and depths are; how to read the grid ("One square a week ...") is in the ⓘ beside
  the heading. Screen readers hear the sentence. Only real open-market trades; a quiet year is drawn quiet.
  **Track record** (see Insider results): the verdict in the
  story serif, "Beat the market in 7 of 9 buys after 90 days, by 6% on average.", only when
  three or more buys have a result in that window, with the three windows side by side under
  it, on the page with no boxes (30 days, 90 days, 1 year: the average against the S&P 500 and "beat it 7 of 9"; "Too few" below three).
  With fewer it says "Too few buys to judge yet." and what it takes. Then one row per buy,
  newest first: the days and ticker in small caps with the amount, the result so far in words
  ("Up 18% since the buy · S&P up 3%"), and the stock after 30, 90 and 365 days with the S&P
  under it, or when that result is due ("in 24 days"; "no prices" when it cannot be measured).
  Six show; the rest open in place; a row opens the company. A footnote says how it is
  measured and to which day. **Every filing**: the usual trade rows,
  newest first, saying what was traded instead of repeating the name, with the
  why-this-matters line; each opens the company; eight, then "See all (N)". The page ends by saying what the records
  cover. People are matched by SEC number, or by exact filed name when a row has none; only
  companies the app covers are listed. Maths in `src/lib/trackRecord.ts`, with tests.
  - **Ways in.** The buyer's line in the buy story; the name under a single insider's entry
    on a company's Timeline and in its Insider trades; the name in a feed row and in a
    group's opened trades; "BIGGEST BUYER" (or seller) under the leaderboard's lead. A name
    inside a row is its own target with room around it, and the row keeps its own tap;
    screen readers get "Open ...'s profile" as an action on the row.
- **Filings.** The lead is the week's most important report as a short story: a sentence from
  the report's own counts ("Microsoft added 7 new risks while revenue grew 18.8%."), the passage
  behind it in the company's words beside a brass rule (the most severe new risk, its quote and
  page), and three figures with their change. Above it, one line: "Updated …" when the reports
  are old, and the filter menu (Newest, New risks, Growing, Shrinking). A sorted list leads
  with its first row. The list under the lead carries the other reports: the lead's
  report is told once, above (it used to be repeated as the first row). Tapping opens the
  report, already loaded. Each row's headline opens
  with a one-word, small-caps description from the report's own counts: MORE RISK (more risks
  added than dropped, amber), SHRINKING or GROWING (revenue against a year earlier, red or
  green), FEWER RISKS or STEADY (grey). It restates a fact; it is never advice
  (`filingVerdict` in `src/lib/reports.ts`).
- **Report.** Set as an article, about half as long as it was. A brass line (form, period,
  filed), a large serif headline built from the counts with its numbers marked, a byline row
  with the logo that opens the company (a row on the page, no box), the facts line ("Revenue
  +12%" with the figure alone in green or red; a positive's label in brass), then **one summary**: the AI summary
  as a single paragraph, "AI summary" under it, and the period's figures across the page
  (mono). No passage is pulled out large (it repeated the first risk). Then the revenue and
  profit bars, the Risks / Positives / Numbers tabs, the EDGAR link and the notes. Each risk
  or positive shows its facts, its title and **its plain summary**; the company's own words
  wait behind one labelled tap, "The filing's words" (with a chevron; 44pt), which opens the
  quote in place in an inset with its page, the inset opening the filing.
- **Watchlist.** The owner's own page. A sentence on the last close ("Two of your four stocks
  rose. Palantir moved most, up 3.05%.") and a line counting what changed. Each company is a
  **compact row**, like a watched row on Today (`WatchPanel`, about 72 to 90pt, not a panel
  with a full-width chart): the logo, the ticker over the name, a small grey line of its two
  months with insider buys and sales as dots, and the price over the day's move. What changed
  is one small note under the name, each part led by its brass word and then only what the
  word does not already say ("Insider CEO bought $1.0M on Oct 2 · Earnings Reports Thu ·
  Filing Oct 28, 2 new risks", not "Insider An insider bought" or "Filing New report filed"),
  one line; the note's words are grey, never green or red (the day's move is the row's colour); screen readers hear every note in full
  and the move over the two months. An earnings date or a new filing is said in the note
  only, not also as an icon by the ticker (only the pinned star and the alerts-muted bell sit
  there). Under the sentence a mono line adds the
  list's average move ("AVERAGE MOVE +0.47%"; no dollars, the app holds no positions; the
  sentence already says how many rose and fell) beside a small reorder button. That button
  turns the page into compact rows with a star and a handle: dragging a handle lifts the row
  and the others step aside (gesture-handler and Reanimated, `ReorderList`), a star pins the
  company to the top, and "Done" returns to the list. Swiping a row right pins or unpins
  it too; a pinned row carries a brass star. Order and pins are kept on the phone per
  account (`src/store/watchOrderStore.ts`), not on the backend. Swipe left or long-press
  removes, with undo. An empty list first shows a faded "Example" of a followed company's
  panel (see Loading, empty and not loaded), then says what the page will do, offers "Add a
  stock", and lists three companies insiders are buying, one tap from followed, a section's
  space below (no rule).

- **Earnings.** The test for this tab: in two seconds, can a first-time reader tell which
  reports matter this week, and why? Content comes first: on a 390×844 iPhone the first rows
  of the list are on the first screen. There is one way to do each thing, every mark says what
  it means in words beside it, and each fact appears once. Top to bottom:
  - **Title row**: "Earnings", with the calendar as an icon button at the right end of the
    title's line (it opens the Earnings calendar sheet). Under it the text tabs This week |
    Just reported.
  - **No summary sentence.** Under the title, one quiet row of numbers and logos
    (`EarningsSummary`): the five largest companies of the week, their logos overlapping, and
    the count in mono at the right. Then the controls and the list; the day chips carry the
    per-day counts. (`earningsSummary`, the sentence, is kept in the library but not shown.)
  - **Two control rows, no more.** (1) The days (`EarningsDayPicker`): one joined track,
    "Week" first, then "Today 10", "Tomorrow 17", "Thu 13"… (the count lighter than the day,
    never a date in a pill; a screen reader hears "Thursday, Nov 19, 13 reports"). It opens on
    today when anyone reports today, else the next day with reports; Just reported opens on the
    latest day with results in (`defaultDay`). Counts follow the filter; a day with none is
    dimmed. (2) The filters (`EarningsFilterChips`), separate outlined chips so they never look
    like days: "All", "Insiders bought 5" (open-market buys in the 90 days before the report),
    "Big movers N" (only once a company qualifies) and "My watchlist N" (only when a followed
    company reports); a chip with nothing to keep is not offered, tapping the one that is on
    turns it off, and each announces its state and count. In Just reported only All and My
    watchlist. Turning a filter on when the chosen day has fewer than three matches shows the
    whole week and says so in one small line ("Showing the whole week: none today.").
  - **The list.** For one day, the only headings are "Before the open", "After the close" and
    "Time not announced"; for the week, the days ("Today" with "Thu, Nov 19" beside it in the
    caption, then "Fri, Nov 20"), and each row says its hour beside the ticker ("After the
    close"). A heading is set in the story serif (22/28) with "6 reports" in the quiet caption
    at the right, and sticks while its group scrolls. One heading level, always. Every group
    is sorted by market value, so the big names lead without a shelf; the first company of a
    group leads it by its place alone: every row is drawn in the same style, the ticker in
    bold Geist, never the company's name in the serif.
  - **A row** (`EarningsRow` on `StockRow`): logo, the ticker in bold, then "Apple · $3.2T ·
    After the close" muted (the timing only where no heading above says it), the EPS estimate
    at the right over a small "est.", then one muted line of context, by priority: insiders who
    bought before the report, in green ("7 insiders bought $5.6M in the last 90 days"); else
    the record as one short phrase, "Beat 2 of last 4" (no dots, no "2 missed": the full record
    is in the company's earnings section). A stock that has moved 8% or more after its reports
    adds "· usually moves ±9%" to the same line, as words, not a chip. A row reads as one
    element and its label says all of it, the misses included.
  - **One date format** (`dayWord`, `whenLabel`, `hourLabel` in `earningsInsight.ts`): "Today",
    "Tomorrow", the weekday within six days ("Thu"), else the date ("Nov 24"), then "before
    the open", "after the close", "during market hours" or "time not announced": "Today ·
    after the close". Headings add the date ("THU, NOV 19"); the company page writes "Thu, Nov
    19 · after the close".
  - **Just reported** (`EarningsResultRow`, the same style): the ticker, "Nebius Group ·
    Before the open", and at the right one number in mono, its one colour ("143%" in green over
    a small "beat est.", "88%" in red over "missed est."; "In line" or "Reported" as a word
    when there is no meaningful number), then one muted line: "EPS $0.30 vs −$0.70 estimate ·
    Revenue beat by 6.0% · Stock fell 6.2% the next day". A part without data is left out. A
    result whose numbers have not arrived keeps the plain row with its estimate captioned
    "est. · pending" (the figure alone read as a price).
  - **Removed as separate sections**, their facts kept: the week strip of bars (the counts are
    in the day track), "The big ones" shelf (size order; the summary names the biggest), the
    "Insiders bought before" card and its sort toggle (the chip with its count and the green
    line on each row), the results bar (the summary), the surprise bar (the words under the
    number).
  - **Rules** (`src/lib/earningsInsight.ts`, with tests). Beat, miss and in line use the one
    rule (`earningsOutcome`): within 1% of the estimate, or half a cent, is in line, so a
    rounding difference is never a beat; revenue uses the same 1% band. The record needs two
    measured quarters before it shows, and says "of 3 recent" rather than "of last 3" when a
    quarter had no estimate. The reaction to a report is from daily closes: before the open
    (or during the session), the close before to that day's close ("that day"); after the
    close, that day's close to the next ("the next day"); time unknown, the close before to the
    session after ("over the two days around it"). The usual move is the average absolute
    reaction over the last eight dated reports; it is "usual" from three, and a row is marked
    (and is a big mover) at 8% or more. It is history, never called an expected move.
  - **Requests.** Records come from one query per 100 companies on screen (paged by 1,000
    rows, cached for hours), purchases likewise; closes are asked for only for companies with
    three dated reports, in one batch reaching just far enough back. Never one request per
    row.
- **Earnings calendar** (the sheet behind Calendar). A wall of logos, one band per day, on a
  five-column grid. The day's biggest company by market value is drawn two columns wide with
  its name (and the runner-up on a day of eight or more, when it is at least a quarter of the
  leader's size); the rest fill the columns beside it and the rows under it. In Just reported
  each tile sits on a tint (green beat, red miss, grey in line, none while pending) so the
  week reads as a heat map; the "Beat +7%" / "−4%" label stays, so colour is never the only
  cue. The list view is unchanged.

- **Search** (the sheet behind the magnifier and "Add a stock"). Before anything is typed it
  lists Recent (companies opened or added from search on this phone, with Clear) and
  "Insiders are buying" (the four most bought in 90 days, from the leaderboard), under brass
  labels. Typing replaces both with results, which now carry logos. From the
  header's search, a name also lists matching **Funds** (logo, name, who runs it, reported
  value) and **Members of Congress** under the companies (name, party and seat, how many
  trades they reported); a row opens the fund or the member. A person's name lists
  **Insiders** first among those (`src/lib/insiderSearch.ts`): the SEC files names surname
  first ("COHEN RYAN"), so every word typed must appear somewhere in the filed name, in any
  order and in part ("Ryan Cohen", "Sternlicht", "ry coh"), from three letters. One row per
  person: the logo of the company of their newest filing, the name given name first, their
  role there ("CEO at GameStop Corp.", "and 1 more" for other companies), and on the right
  their latest open-market trade in money colours over its ticker and day ("Filed Thu" when
  they have none). Whole-word matches come before the start of a word, then anywhere; within
  that, the most recent filer first. A row opens their profile and its track record.
- **Inbox** (the bell between search and the account disc on every tab; `src/lib/inbox.ts`).
  Notable events at the companies on the watchlist (the account's or the guest's), from the
  last 30 days, newest first under the same mono day labels as Insiders: an open-market buy
  from $10K (one filing's rows summed), a sale of $1M or more, three insiders buying in ten
  days, a member of Congress trading the stock, results, a filing report, a 5% stake. Each is
  one plain sentence with the role and name ("CEO Ryan Cohen bought $22.8M of GME") over a
  small line naming the kind (in its money colour), the ticker (mono) and the time (`MetaLine`);
  a rare event (a $10M+ buy, a cluster buy) carries the gold edge and its label; a row opens the company (the
  trade or the results highlighted), the member, the report or the stake. Signed in, the alert
  switches decide which kinds show and a muted company shows nothing; a guest sees every kind.
  A brass dot in the gutter marks what is new since the inbox was last opened (kept on the
  phone as that moment and the day-only items then on screen, plain JSON); the bell carries the
  count in a brass badge ("9+" past nine) and fills while there is one. Opening the inbox clears
  it. With nothing watched it shows a faded "Example" of what it will hold, says so in words and
  offers the Watchlist. No push, nothing written.
- **First run.** The first time Today opens with nothing followed, a sheet offers the eight
  companies insiders bought most and asks for up to three ("Follow 3 companies"), or "Skip
  for now". It is offered once per account per phone and never to someone who already
  follows a company.

## The tape

One slim line under Today's date line, in Geist Mono 12, drifting right to left at 26 points a
second in a seamless loop (`TickerTape`, `src/lib/tape.ts`, `src/hooks/useTape.ts`).

- **What it carries, in order:** the three indexes (S&P, Nasdaq, Dow), the watchlist in the
  owner's order (twelve at most), then the largest companies in the universe by market value,
  without repeats, 22 symbols in all.
- **Each quote** is the company's logo on an 18pt disc (its initial when there is none), the
  ticker in ink, the price in the secondary grey and the day's move in
  green or red with its sign: "NVDA 192.57 +1.24%". An index shows its name and move only: the
  app follows the indexes through the funds that track them (SPY, QQQ, DIA), and a fund's
  price is not the index level, so no price is printed for it.
- **Prices** are the last close and the move against the close before it. While Today is in
  front, the app is open and the market trades, each symbol's latest trade from the shared
  price socket replaces the close, measured against the previous day's close. The tape
  subscribes only while it is on screen, flushes prices to the screen at most every two
  seconds, and the socket refuses anything past the feed's 50 symbols. A price or move that
  changes ticks (see Motion and touch).
- **Touch.** A finger on the tape holds it still; dragging moves it and a flick settles back
  to the drift; a tap on a company opens it. Indexes do not open anything.
- **Motion.** One frame callback on the UI thread moves it; nothing re-renders per frame. It
  stops when another tab or screen is in front and when the app is in the background. With
  Reduce Motion it is a still row that can be swiped.
- **Not live.** When no quote is streaming, each lap opens with a grey small-caps tag saying
  what the prices are: "AT CLOSE" outside trading hours, "LAST CLOSE" while the market trades,
  or "CLOSE OF OCT 28" when the stored closes are older than the last finished session.
- **Edges** fade into the page colour over 44pt, eased so a quote dissolves at the edge
  instead of being cut (the same gradient as every row that scrolls sideways).
- **States.** Four short skeleton bars while loading; if nothing loads the line is absent.
- **Screen readers** get one sentence ("Markets: S&P down 0.54% ... Your watchlist: ...")
  instead of every moving quote.

## Share cards

A trade or a filing report can leave the app as an image (`src/lib/shareCard.ts` for what it
says, `src/lib/shareCardDraw.ts` for the drawing, `ShareCardSheet` for the sheet).

- **The card** is 1080 by 1350 (4:5), drawn with Skia in the app's own type and colours, in
  the mode the app is in. From the top: the company's logo beside a brass small-caps line
  ("INSIDER BUY · FILED NOV 12"); the sentence in the serif with its key number marked as in
  the app (by its colour alone); a quiet byline; then, for a
  trade, the stock's three months edge to edge with the trade as a captioned dot and the move
  since, or, for a filing, the newest risk in the company's own words beside a brass rule
  with its page; up to four figures in the mono face; a hairline; the Keyhole P with
  "InsiderPulse", and the small print: the source and "Not investment advice."
- **Never cut, never invented.** The headline steps down in size until it fits; a quote steps
  down before it is ever shortened; a routine filing (a tax sale, a plan sale) is worded as
  what it is, without a marked number or a chart; a card with no prices has no chart.
- **Where from.** The share button on the buy story; the share button in a report's bar; the
  share button in a company's bar (the past year's biggest open-market trade); touch and
  hold any trade row (Insiders, a group's trades, the company page), which is also a
  screen-reader action. A group row shares its biggest trade.
- **The sheet** shows the card as it will be sent, then "Share image" (the system share sheet
  with a PNG file) and "Share as text" (the same sentence as before the cards existed). On a
  desktop browser the button reads "Save image" and downloads the PNG; a browser that can
  share files shares it. If the image cannot be drawn, the text share is still there.

## Why this matters

One plain line that says whether a trade is signal or noise, worked out on the phone from rows
the app already holds (`src/lib/tradeContext.ts`, with tests). No score, no verdict: a fact.

- **One note per trade, the most telling one**, in this order: it is routine (a sale under a
  plan set up in advance, a sale to pay tax, a sale of just-exercised options, an award, a
  withholding, an exercise, a gift); it is one of several insiders trading the same way within
  four days; (in the buy story only) the buyer's past buys against the market, when at least
  three have a result ("This CFO's past buys beat the S&P 500 7 of 9 times after 90 days.");
  it is their first buy in three months or more; it is their largest of three or
  more; it changed their stake by a fifth or more, or opened a position; it is larger than
  their one earlier buy; it is their first on record.
- **Honest about the past.** The database only goes back so far, so every claim about history
  says "in the app's records" and nothing claims a first ever. A fund and its general partner
  filing the same trade count as one buyer.
- **Where.** The buy story: a brass "Why this matters" (grey "Routine filing" for a
  routine one) over one sentence, between the move since the buy and the facts; its pages now
  scroll, so nothing is cut on a small phone. The company Timeline: a third quiet line under a
  single insider's entry, in fewer words ("One of three who bought within days."); "first on
  record" and stake changes are left out there, because they would repeat down the list or
  restate the line above. A company's Insider trades: only the routine line, under routine
  filings. The insider profile's list of filings, where "their largest" has to hold against
  later trades too. Feed rows carry no note: they are dense already.

## Insider results

How someone's open-market buys have done so far against the market (`src/lib/insiderResults.ts`,
with tests). Facts about the past, true even for one buy; never a forecast, never "will".

- **A buy** is an open-market purchase the database counts as one (`signal_direction` 1: code P,
  not under a plan, a plausible price, the current parser). Awards, exercises, gifts, plan trades
  and suspect prices never count.
- **One decision.** Buys by one person in one company each within five calendar days of the one
  before are one decision, measured from its first day, so a spree is one result and not many wins.
- **From** the price paid (share-weighted across the first day's lots) when it is within 25% of
  that day's close, the rule the chart uses for "since an insider bought"; else the day's close.
- **To** the first close on or after 30, 90 and 365 calendar days later, and the latest close
  ("so far"). The S&P 500 (SPY's dated closes, read from `market_prices`) is read as of the same
  two days; the difference is the excess, and a buy "beat the market" when it is above zero.
- **Never extrapolated.** A window past the newest close is "not yet", with the day it is due; a
  window with no close within a week of its day, a delisted stock, or a stretch with a
  session-to-session jump beyond −45% or +90% (a split, a broken series) is not measured. Neither
  counts as zero or enters an average.
- **Judging.** A record is summed up only from three measured decisions in a window, in the
  longest window that has them; with fewer the app says "Too few buys to judge yet".
- **Requests.** Only while an insider page (or a buy story whose buyer has three past buys) is
  open: the person's trades, the closes of at most eight companies they bought (the company
  page's own 2Y query, so cached) and SPY once. No list row fetches prices for this.
- **Ranking, later.** `rankInsiders` (tested, no screen) orders records with three or more
  measured decisions by their average excess shrunk toward the market (n / (n + 6)), then a hit
  rate shrunk toward a coin flip. On the app's records in November 2026 (buys mostly from July
  2026 on) seven insiders had three measured 30-day results and none had three at 90 days, so a
  "best insiders" list would rank luck. It ships once the trade history is backfilled.

## Market hours

`src/lib/marketClock.ts` knows the US stock market's day: New York time from the
daylight-saving rule (not the phone's time zone), weekends, the ten market holidays with
their observed days, the 1:00 PM early closes, pre-market from 4:00 AM and after hours for
four hours past the close.

- **Today** carries one line under the date (`MarketLine`): a 7pt dot and a sentence in the
  caption face. Green dot: "Market open, closes in 2h 14m" ("closes early in" on a 1:00 PM
  day). Grey dot: "Pre-market, opens in 1h 20m", "After hours, opens Mon 9:30 AM ET". Ring:
  "Market closed, opens Mon 9:30 AM ET", or the holiday by name ("Thanksgiving, opens Fri 9:30
  AM ET"). Screen readers hear it spelled out. It keeps its own 15-second clock.
- **Company page.** Outside regular hours the price's note reads "AT CLOSE" instead of
  "TODAY", and where the Live pill sits there is a grey "PRE-MARKET", "AFTER HOURS" or
  "MARKET CLOSED" (a ring when closed). It gives way to the "AS OF" note when prices are old.
- **Keeping it right.** Holidays and early closes are computed from the exchanges' standing
  rules, and the tests compare them with the published calendars for 2025 to 2027. Nothing
  needs typing in for a new year, but: add an unscheduled closure (a day of mourning, a
  storm) to `SPECIAL_CLOSURES` or `SPECIAL_EARLY_CLOSES` when one is announced, and each
  year add the newly published calendar to `marketClock.test.ts` so a rule change is caught.

## Controls

0. **Rows that scroll sideways** (text tabs, chips, the Earnings days and filters, Since you
   were last here, Today's tile shelves; `FadeScroll`) never show a word cut at their edge:
   where there is more to see, that edge fades into the page over 32pt (an eased gradient,
   only on the side that has more, read on the UI thread as the row moves), and a flick comes
   to rest with an item at the gutter. A row that fits shows no fade and does not move.
   Choosing a tab that is cut off moves the tabs just enough to show it whole and rests on a
   tab's start; a tab already in full view is never slid to the centre (that left "ides" of
   "Live trades" at the edge). The tape's edges fade the same way, over 44pt, because it moves.
1. **Text tabs** switch what a screen shows. The current tab is ink with a brass rule that slides.
2. **A filter menu** (`FilterMenu`) filters or orders a list: one quiet pill in the raised
   tint that names the current choice with a chevron ("Key trades ⌄"), in the Label role, 44pt
   to the touch. Off its default the words turn ink and still name the choice ("Buys ·
   Democrats ⌄"). A tap opens a short sheet: the choices as 44pt rows, a check mark on the
   current one; tapping a row chooses it and closes the sheet. Where filters combine (the
   Congress view) the sheet has a small heading per group and each group an "All" row first:
   one choice per group, and All in every group means everything. A screen reader hears
   "Filter: Key trades, button. Double tap to change." ("Sort:" for an order). A list screen
   never carries a row of chips; chips remain for a choice inside a page (a fund's quarters).
3. **Range pills** on the chart: mono labels, one ink pill that slides.
4. A compact **segmented toggle** sits beside a section heading for a two-way switch: a pill
   track in the raised tint with a pill thumb a step up (a card, so on paper it is printed
   white with the card shadow). Chips, the range pill and the toggle are one family: all pills.
5. The **tab bar** is five glyphs, each with its word under it (Ionicons, the app's one icon
   set: a newspaper for Today, people for Insiders, a page for Filings, a calendar for
   Earnings, a star for Watchlist). At rest a glyph is an outline in the tab grey; the current
   tab's is filled, in ink, with a brass dot above it. The dot slides between tabs, and the
   new glyph settles in from a touch smaller on the press spring (still with Reduce Motion).
   A brass rule along the bar's top edge was tried and dropped: it read as an underline of
   whatever scrolled above it.

## Charts

- One thin line, never smoothed, with its colour fading away beneath it: strongest at the
  line's highest point, most of it gone a third of the way down, nothing at the bottom edge
  (`FADE_STOPS` in `src/lib/chartMorph.ts`; 30% at the top in dark, 22% in light). On the
  company chart a soft light also hugs the underside of the line, so the fade starts at the
  line everywhere and not only under its peak. The glow above the line is dark mode only: on
  paper the top edge of the line stays crisp. Leads and watchlist panels use the same fade a
  little fainter; sparklines in rows have none.
- **The chart is the product.** Dragging across the company chart is magnetic to insider trades:
  the crosshair lands on the trade with a firmer tap, the dot grows, and the header shows who
  traded, how much, and what the stock has done since.
- **Two fingers measure.** A second finger on the company chart turns reading into measuring
  (`src/lib/chartSpan.ts`, with tests). The stretch between the fingers is shaded: a faint ink
  band and the fade under the line in green or red for the stretch's direction; each end has
  its own crosshair and dot; one label over the stretch carries both dates. The header reads
  the later point's close, the dollar and percent change between the two, and the dates
  ("+$4.42 +11.85% SEP 14 – OCT 28"), with the number of trading days under it.
  - **Since an insider bought.** Either finger is drawn to a trade's dot, as one finger is.
    When the earlier point is a purchase, the reading is the gain since that purchase: "Since
    Margaret Ellison, Director bought", "Paid $40.98 a share · 4 trading days to Nov 13", and
    the change measured from the price in the filing (share-weighted across that day's buys)
    to the later point. A filed price more than 25% from that day's close cannot be compared
    with the line (a split since, a typing slip), so the day's close is used and the line
    says so. A sale never anchors. One finger resting on a purchase still reads the gain to
    the latest close, as before.
  - Lifting one finger goes back to reading a single day with the other. The page does not
    scroll while a finger is on the chart.
  - **Web.** Hold Shift and drag: the stretch runs from where the drag began. Without Shift
    the mouse reads one day, as before.
  - **Screen readers.** The chart is an adjustable: swiping up or down moves the cursor a day
    (or a step of a long range) at a time and the day and its close are read out; "Back to the
    latest price" is one of its actions.
- A dotted rule at the period's opening price.
- **Moving averages** on the company chart's 1Y and 2Y views only: the 50-day as a thin solid
  line in the secondary grey and the 200-day dashed in the muted grey, faint, under the price,
  on its scale and only where defined (a recent listing has the 50-day alone). Never green or
  red: those mean insiders' money. The key says "50-day average" and "200-day average" on a line
  of its own, and changes with the pill so nothing under it moves later. Like the trade dots,
  they leave as a new range bends in and return as it settles; their paths are built once per
  range, never per frame of a finger.
- **The latest price is a dot** at the end of the company chart's line, in the line's colour
  with a faint halo (trade dots are larger and ringed in the page colour, so the two never
  read alike). The line stops 16pt short of the right edge to give it room; the fade carries
  on level to the edge. While the market is open and the price is today's quote the dot sends
  out a ring every 1.8s; before the open, after the close, on a holiday, or when prices are
  old, it is still. Still illustrations (sign-in, welcome) have no end dot.
- **Changing range bends the line.** The old range stays on the chart until the new closes
  arrive, then the line, its fade, the opening rule and the end dot move to the new shape in
  520ms; a line that turns from up to down changes colour on the way. Both lines are cut at
  every point either has, so the first frame is exactly the old chart and the last exactly
  the new one. Trade dots and captions leave at once and return as the line settles. A range
  picked while the last is still bending starts from wherever the line is.
- **Trade dots** have a ring of the page colour. The biggest trades in view get a mono caption
  ("CEO bought $1.0M") on a raised pill, joined to the dot by a faint leader. Captions keep the
  gutter, never cover another caption or dot, and hide while scrubbing.
- **A fund's portfolio is one donut** (`PortfolioDonut`; `holdingSlices`, `sectorSlices` and
  `donutSummary` in `src/lib/funds.ts`, with tests). It replaced the position map (a treemap)
  and the sector bar, which said the same thing twice in two forms. A **Holdings | Sectors**
  toggle sits beside the "Portfolio" heading.
  - **Holdings:** the eight largest positions one slice each, then one "Everything else"
    slice. One hue by rank, brass for the largest fading to a warm grey for the eighth
    (`holdingColor`, from `holding-from` to `holding-to`; every step holds 3:1 on the page
    and a card, tested), and the rest in the faintest grey: colour shows order, never a
    category, and a rainbow would have read as one.
  - **Sectors:** every sector in its own sector colour; sectors under 2% of the value are one
    "Other" slice (a single small sector keeps its name), and "Unclassified" is last and drawn
    hollow, two thin lines along the ring's edges.
  - **The ring** is 232pt across and 26pt thick, slices 3pt apart along its middle, square
    ends. It draws itself round from the top in 900ms when it appears and when the view
    changes; still with Reduce Motion.
  - **The centre** says the whole: the reported value of the long positions in the serif and
    "29 POSITIONS" under it. Touching a slice, or its row in the key, picks it out: it grows
    6pt, the others dim to 28%, and the centre says its name, its share in the serif and its
    value. Touching it again lets go; changing view starts from the whole.
  - **The key** is in words under the ring, one 52pt row per slice: swatch, name, the ticker
    and value (or the value and how many positions) on a mono line, and the share. The shares
    add up to exactly 100.0 (`roundedPercents`; "Other" is the sum of its members' own shares).
    In Holdings a position the app covers has a chevron that opens its company, as the map's
    blocks did. In Sectors a row filters the holdings list below to that sector, as the bar
    did ("Other" opens in place to its sectors, each of which filters); a line under the key
    says how much of the value has a sector.
  - Nothing the map showed is lost: each position's weight is in the key for the eight
    largest and in the full holdings list for all of them, with the tap to the company.
  - **Screen readers** hear the ring as one sentence ("Largest positions, as a share of
    reported value: Apple 22.0%, American Express 17.1%, ...") and each key row as one element.
  - A company's **Held by funds** stays a list: each fund's weight is a share of a different
    portfolio, not a part of one whole, so a donut there would draw a sum that means nothing.
- **Fund charts move once.** The donut draws itself round and the value line draws itself in;
  nothing with Reduce Motion.
- **Buying vs. selling** (the monthly bars on a company's Insider trades page) is set like every other chart: the
  months and three values in Geist Mono 10 in the muted grey, no axis rules, faint gridlines
  (they help read a bar's height), bars with 2pt rounded tops, and the key as a dot, the
  series' name and its total in the mono face ("● Buys $16.7M").
- Sparklines in rows are grey: the number beside them carries the direction. Only watchlist rows (on Today and the Watchlist tab) still carry one; feed rows have none.
- On the web, sparklines draw on 2D canvases (a page allows only a few WebGL canvases).

## The light behind the top of a page

A very quiet light whose tone is the page's money (`MoodGlow`, `src/lib/mood.ts`, with tests).
One rule on both pages that have it: **light means money moving**, as green and red do
everywhere else, so there is no light at all when nothing moved one way.

- **Today: the market's day.** Read from the three indexes already on the tape, so it costs
  no request and never disagrees with the numbers under it. Green when their average move is
  up, the app's red-orange when it is down, and no light when the day is flat (under 0.15%
  either way), when the closes are from an older session ("CLOSE OF OCT 28"), or when nothing
  has loaded. (It used to turn brass on those days; brass is a label colour, not money.) The
  index moves on the tape just under it say it in numbers.
- **A company: the insiders' year.** Green when open-market buying outweighed selling over
  the past year, red the other way, and no light when nothing moved or the two sides are
  within 10% of each other (`insiderMood`). The page carries no sentence about it (the insider
  sentence already says which way the money went); what the light means is in the Key stats
  ⓘ (`INSIDER_LIGHT_NOTE`). Still, never breathing.
- **Quiet.** An ellipse of colour centred on the top edge, falling to nothing 360pt down. At
  its brightest point it is 7% in dark and 4.5% on paper, rising with the size of the move
  to 14% and 9% on a 1.5% day (or a one-sided year). The tests blend the strongest glow into
  the page and check every text colour still reads at 4.5:1 on it, in both modes.
- **Motion.** Today's fades in once, breathes between 72% and 100% over 5.2 seconds while
  Today is in front, and cross-fades (or fades out) when the tone changes. Still with Reduce
  Motion; still when another tab is in front.
- Decoration only: screen readers skip it; the words are on the page.

## Rare, large events

A few rows deserve a second look, and say so (`src/lib/notable.ts`, with tests). One rule for
every screen that shows them (Today's tiles, Insiders, a company's trades, an insider's
filings, the inbox), and it is a fact read off the filings, never a score:

- an insider's **single open-market purchase of $10 million or more** ("Rare: $10M+ buy");
- **three or more insiders** of one company buying on the open market **within 10 days** of
  each other, $1 million or more between them ("Cluster buy"). In a list each of their rows
  carries it (`clusterBuyIds`, worked out once per list); a group row carries it when its
  buyers qualify, or "Rare: $10M+ buy" when one of them bought $10 million or more. The inbox
  lists every 10-day window with three buyers (`buyWindows`, as the push alert counts them),
  and only the rare ones are gold;
- a **stock trade a member of Congress reported in a range starting above $500,000** ("Rare:
  $500K+ trade").

It fires seldom: on the app's records (snapshot of Nov 16, 2026) 135 of 7,023 open-market rows
were $10M+ purchases (1 in 52) and 331 sat in a qualifying 10-day window (1 in 21); without
the $1 million floor the window caught 1,058 rows, one in seven, so the floor stays. Congress:
16 of 3,165 stock trades. A sale by an insider never qualifies, routine or not; awards,
exercises, plan trades and rows with an implausible price are not open-market purchases.

- **The label** (`NotableTag`): a plain muted word, never brass and never on a tint. On a list
  row it is the one word "Rare", opening the row's second line ("Rare · CEO and director"):
  the amount on the first line already says how big. Above a headline or on a Today tile it
  is the label in full ("Rare: $10M+ buy", "Cluster buy"; Today's tiles use the same cluster
  rule over the feed it loaded).
- **The gold edge** (`RareEdge`) is kept for Today's shelf tiles only, which are cards: a fine
  brass hairline round the card over the faintest brass warmth. List rows no longer carry it.
- **The glint** (`NotableSheen`, on a tile's edge). The first time such a tile is shown in a run of the app, one
  soft band of brass light crosses it, slowly (1.7s), after the row has risen into place, so
  the edge seems to catch the light once; then the view is removed. Scrolling back,
  refreshing or filtering does not replay it. Still with Reduce Motion.
- **Screen readers** hear why as the end of the row's own label ("Rare: an open-market
  purchase of $10 million or more").
- Today's story is not framed: it is the week's biggest buy and the page's cover already.
- This is the one exception to "don't add a marker to make something pop": it is rare by
  rule, and it states a fact.

## Numbers and words

Price moves are signed with a true minus ("+1.24%", "−0.76%"). Dollar amounts carry a sign
("+$3.0M"). Headlines spell amounts out ("$48.2 million") and drop legal suffixes from names
("Coca-Cola", not "Coca-Cola Co"). Small counts are words ("Seven insiders"). The wording of
every headline, lead and watchlist note lives in `src/lib/headline.ts`, with tests.

- **One minus.** Every negative number in the app, money, prices, EPS, percentages and counts,
  carries the true minus (U+2212), never a hyphen: `formatCurrency`, `formatPrice`,
  `formatCompactCurrency`, `formatPercent`, `formatEps` and `formatSignedCurrency` all write it
  (`MINUS` in `src/lib/format.ts`). Screen readers say "minus".
- **One compact money format**: "$1.3M", "$250K", "$4.98T", "$812"; signed when it is a flow of
  money ("+$3.0M" bought, "−$450K" sold: `formatSignedCurrency`). A market value is never signed.
- **Market value only when it is real** (`knownMarketCap`, `src/lib/marketCap.ts`, with tests).
  The backend creates every company with a placeholder market cap of exactly $1,000,000,000 and
  replaces it only when its market-cap job reaches the company; the job only picks companies with
  open-market trades, so 358 of the 1,506 companies the app covers (Lowe's and TJX among them)
  still carried it. A value without a refresh stamp, or (where the stamp is not sent) exactly one
  billion dollars, is shown as nothing: the Earnings row says "Lowe's" without a size, the company
  page shows Finnhub's figure instead (`marketCapFor`), the tape skips it, and size ranking puts
  it last.

## Key stats

One card under the company chart (`KeyStats.tsx`; the words in `src/lib/keyStats.ts`, the
averages in `src/lib/movingAverage.ts`, both tested), the densest thing on the page and so
the plainest: read top to bottom in a few seconds, each figure once, no sub-captions.

- **52-week range** (top): the line from the low to the high, the price an ink dot on it,
  each end's price in mono with its date under it ("Nov 18", "Dec 11, 2025"), and between
  them "38% below the high", "Near the high" (within 3%), "At its high" or "At its low".
  Finnhub's high and low against the live price; without them, or when they cannot be this
  stock's (the price more than 25% outside them, as a split on one side does), the past
  year's closes, labelled "52-week range, from closing prices".
- **Moving averages**: one line, no label of its own, "50-day $13.36 · 200-day $16.24", each
  figure green when the price is above that average and red when below (the way trading
  sites show it). With fewer than 200 closes, the 50-day alone and why ("No 200-day average
  yet: 98 days of prices"); under 50, nothing. A cross in the last 20 trading days is a short
  muted line under it: "Death cross Nov 11" ("Golden cross ..."); the sentence ("The 50-day
  crossed below the 200-day on Nov 11: a “death cross”.") leads the ⓘ's note on crosses and
  is what a screen reader hears. A split-sized jump starts the averages again.
- **Four stats, two by two**, the figure alone under a one-word label, on every phone width:
  - **Market cap** (the database's when real, else Finnhub's): "$4.1B".
  - **P/E**: "18×" ("Over 1,000×"); a loss is "Lost money", never a negative multiple. A
    screen reader hears "18 times earnings".
  - **Dividend**: "9.6%", the indicated yield (the trailing one can be far off after a cut);
    "None" when the company's figures are in and it pays none; absent without the figures.
  - **1 year** (never the year to date, which is a few days in January): the move in its
    colour ("−37%"), "S&P 500 +12%" muted under it, both from closes over the same days.
    Absent for a stock listed less than a year ago or across a split.
- **Analysts**: one quiet row at the foot of the card, "Analysts · 12 of 15 say buy ›" (the
  card's only control; 44pt). It opens a small content sheet: "Analysts in November", the
  sentence, the bar of buy, hold and sell in ink, grey and faint grey (never green or red),
  and the three counts with their shades. Ratings over a year old are not shown; no ratings,
  no row.
- **Next earnings** is not on the card: the Timeline leads with it.
- **Layout**: one level of labels (Geist, sentence case) over values in Geist with their figures
  in mono. No highlighter, tint or box behind any number.
- **Missing is absent.** A stat without its figure is left out, never "N/A"; a card with nothing
  is not drawn.
- **Loading**: a skeleton of the card's own size (the range, a line, two rows of two, the
  analysts' row) until every read it needs is in or has given up (a paused read waiting for a
  connection, or one switched off without a key, is not waited for); then everything at once,
  so nothing in the card moves as figures land.
- **One ⓘ** in the top corner explains moving averages, the crosses (this stock's own first,
  when it has had one), P/E and the dividend, and what the light behind the top of the page
  means (it is the page's only ⓘ), in a content sheet short enough for a 320pt phone.
- **Finnhub**: `stock/metric` and `stock/recommendation` through `finnhub.ts`, the key in a
  header. Kept 12 hours and saved offline as plain objects. No key, a rate limit (the free plan's
  60 a minute, shared with the quotes), a refusal or no connection leave those stats out
  quietly; a limit or a refusal is not retried. The quotes come first: after any 429 the card's
  reads stay away for a minute, and they never take more than 24 calls of any minute.
- **Memoised**: a finger on the chart never redraws the card (`renderCounts.test.tsx`); opening
  the analysts' sheet redraws only its row.

## Dates and times

One way to write a day, everywhere (`src/lib/dates.ts`, with tests). Days are calendar days
("YYYY-MM-DD"), compared with no time-zone shift; a timestamp becomes a day on the phone's own
calendar.

- **A day**: "Today", "Tomorrow", "Yesterday", the weekday within six days either way ("Thu"),
  else the date ("Nov 24"), with the year only when it is not this year ("Nov 24, 2025")
  (`dayWord`). After another word the first three are lower case ("filed today", "filed Sat").
  The Earnings day track also names the seventh day by its weekday, since today is "Today".
- **A day standing alone** (a heading, a line of its own): "Today", "Yesterday", "Thu, Nov 19"
  (`dayHeading`); as a list's day heading it is Geist, sentence case: "Thu, Nov 19".
- **Inside a sentence**: "today", "on Thursday", "on Nov 24" (`dayPhrase`).
- **A moment**: "just now", "12m ago", "3h ago" within the last 24 hours, then the day it fell on
  ("Yesterday", "Sat", "Nov 12") (`whenAgo`, and `timeAgo` in format.ts). Never "2d ago": a count of
  days is harder to read than the day. A row under its day's heading (the Insiders feed) adds only
  the time within the day ("CAT · 2H"), or nothing.
- **People are written given name first.** SEC filings list a person surname first ("KOWLZAN
  MARK W"); the app writes "Mark W Kowlzan" (`prettifyName`, `givenNameFirst` in format.ts,
  with tests). Only a name of two or three words (and a Jr or numeral) with no firm word,
  particle ("van", "de la"), comma, digit or bracket is turned round; firms and names the rule
  cannot be sure of keep the filing's order.
- **A date of record** (a filing's period end) keeps its year: "Sep 30, 2026" (`fullDay`).
- A month: "November 2026" (`monthYear`).

## Motion and touch

One tempo, kept in `motion` in the theme: 180ms for small changes, 260ms for a row opening in
place (`Collapsible`), 460ms for an entrance with
40ms between rows, 700ms for a chart drawing in, 520ms for it changing range, and three springs (press and sliding indicators, the tab
dot, sheets). None of them bounces. With Reduce Motion everything lands instantly.

- **Entrance.** The first time a screen is shown, its lead and first rows fade up into place
  one after another (`useEntrance` and `Rise` in `src/components/Rise.tsx`). It happens once per
  screen per run: rows that mount later while scrolling, paging, filtering or refreshing simply
  appear. Company and report pages do the same with their header. Every list view takes part,
  Stakes included, and each tab's hero rises first (index 0).
- **One touch, one answer.** Everything drawn as a thing you press (a hero, a tile, a chip, a
  button, an icon button, the report card) sinks a little on the press spring and gives a light
  selection tick (`Touchable` with `haptic="tick"`; `"tap"` for a committed action such as
  Done). A full-width list row lights up under the finger instead and stays silent, as rows
  do in the system's own lists. With Reduce Motion nothing sinks; it only dims.
- **Nothing cuts: the logo travels** (`HeroFlight`, `src/lib/heroFlight.ts`). Opening a company
  from a row, tile, chip, the tape, a Watchlist panel or the logo on Today's story (its own tap
  target; the story's tap still opens the full story) lifts its logo off the place that was
  tapped and flies it to the logo at the top of the company page (48pt, beside the name) while
  the page arrives underneath: 260 to 340ms, one eased straight line, shrinking or growing
  evenly. The same flight carries a member of Congress's portrait from a Congress row or lead
  to the top of their page (84pt), and a fund's logo from the Funds view, its lead or a
  company's Held by funds to the top of the fund's page (56pt) (`HeroSourceMark`,
  `HeroTargetMark`, keyed "MEMBER:<id>" and "FUND:<id>"; `pushedHero`). Insiders have no
  portraits in the records, so their profile opens the ordinary way. Search lives in a sheet,
  a separate layer above the app that is closing as the page opens: a logo flying out of it
  would be hidden by the sheet itself, so those pages open the ordinary way too.
  - **How.** It is an overlay above the navigator, not the libraries' shared-element
    transition: Reanimated 4.5's is behind an experimental build flag that is off, and
    react-native-screens 4.26 has no zoom transition in its stable stack. Every company logo
    registers itself; when a company page is pushed, the logo nearest the finger is the one
    that lifts; the page's logo slot says where to land. The logo leaves at once for where a
    company page's logo always is, and bends its course if the page reports another place.
  - **There is only ever one logo.** The tapped logo is unseen while its copy is in the air,
    the page's logo is unseen until the copy lands, and the slot is in the same place in the
    page's skeleton, so nothing jumps when the page loads.
  - **It only decorates the push.** The page opens at the usual speed whatever happens. No
    logo near the finger (a link in a sentence, a notification), a logo inside a sheet or the
    buy story, a page that never reports its logo, anything measured off screen, or Reduce
    Motion: no flight, the ordinary push, and both logos shown as normal.
  - The ticker does not travel: the bar's title is placed by the system and cannot be met
    exactly; the bar shows it as before.
- **Tabs** dissolve into each other in 180ms while the dot travels (a plain cross-fade; a
  tab's first showing already rises into place). Nothing with Reduce Motion.
- **Tab bar.** Five glyphs from one family drawn with one 2px stroke (Feather: sunrise, users,
  file-text, calendar, star), so they read as a set; the current tab is in ink with its label in
  ink and the brass dot over it, the rest grey. There is one brass dot and it travels: changing
  tab springs it to the new glyph, and the glyph settles in from 84% on the press spring.
  Text tabs' rule, chips and the range pill slide the same way.
- **Sheets** (`src/components/Sheet.tsx`). On an iPhone a tall sheet is the system page sheet,
  which follows the finger and flicks away on its own. On Android and the web, and for short
  sheets everywhere (the explanations behind an info button), the sheet is drawn by the app: it
  springs up over a dimmed page, follows a drag on its handle and title, springs back if let go
  early, and leaves when dragged past 28% of its height or flicked. Tapping outside, the
  Android back button and Escape close it. Every sheet in the app is this one component
  (search, the earnings calendar, share, first run, explanations), so they open on one spring
  and close on one curve: 240ms, starting gently and accelerating away down the path it came
  up, the dimmed page clearing with it; a flicked sheet carries on at the finger's speed.
- **Charts** draw in from the left once, the first time they have prices (the company chart,
  and the charts in leads and watchlist panels), with trade dots and captions arriving as the
  line finishes. After that the company chart bends from one range into the next (see
  Charts). Small sparklines in rows do not animate. With Reduce Motion the new range simply
  appears and the end dot never pulses. All of it runs on the UI thread.
- **Numbers roll in like an odometer** (`TickingNumber` with `rollIn` and `settle`,
  `odometerSlots` in `src/lib/ticking.ts`, with tests). When the company price or a buy
  story's amount first shows, each digit is a wheel that turns up from 0 to its digit, the
  wheels starting 45ms apart from the left and easing to a stop over 720ms; zeros, the "$",
  the point and commas stand still. When what the price stands for changes (a stored close
  giving way to the live quote, a scrubbed chart let go) only the digits that differ turn,
  through every digit on the way (up for a rise, down for a fall, wrapping past 9 like a
  counter). One timing on the UI thread drives every wheel; nothing re-renders while they
  turn, and the digits sit in the same cells as at rest, so nothing beside them moves. While
  a finger scrubs, the number simply follows. With Reduce Motion the value is just there.
  (This replaced a count-up that redrew the number on every frame for 650ms.)
- **Live prices tick** (`TickingNumber`, `src/lib/ticking.ts`). When a live price changes, only
  the digits that changed roll (up for a rise, down for a fall, 320ms) and the whole number is
  washed green or red, holds for 220ms and fades back to its resting colour over 520ms. The
  day's move beside it rolls with it in its own green or red. It is used on the tape, Today's
  watched rows, the Watchlist panels, the company price and the price in the company's bar.
  - **Only a real move ticks.** Nothing moves the first time a number is shown, when a row is
    reused for another symbol, when a stored close gives way to the provider's quote (that is
    the number arriving), or while a chart is being scrubbed.
  - **Cheap.** At rest a price is one piece of text; the rolling digits exist only for the
    second a tick lasts, laid over the text so nothing beside it shifts. Lists read prices from
    one `LivePricesProvider` (quotes, plus trades from the shared socket flushed every two
    seconds while the screen is in front), and only the two figures of a row redraw on a tick,
    not the row, its chart or the screen.
  - The serif price is drawn digit by digit (`split`) because a proportional face set in pieces
    is not exactly as wide as the same text in one piece; it shrinks to fit its line itself.
    Every digit sits in a cell of one width (`digitWidth`, see The price), so a tick never
    moves the digits beside it.
  - **Reduce Motion:** no roll; the number takes the colour for a moment and returns.
  - **Screen readers** get the plain number, never digit fragments.
- **Press.** Rows light up at once under the finger and the light fades on release
  (`RowPressable`); tiles, chips, buttons and leads sink slightly (`Touchable`).
- **Haptics.** A selection tick for tabs, chips and chart scrub; a soft tap for buttons and
  when a pull passes the point where letting go refreshes; a success tap when a company is
  added to the watchlist. Silent on the web.
- **Pull to refresh** (`useBrandRefresh`, `BrandRefreshView`, `src/lib/pullRefresh.ts`). On
  the five tabs the spinner is the Keyhole P, 36pt, drawn from views (`KeyholeMark`) so its
  green dot can move. Pulling the page opens a gap under the status bar and the mark fades in
  there; the dot grows with the pull. At 76pt the dot swells and the phone taps once: letting
  go now refreshes, pulling back cancels. While loading, 60pt stays open and the dot beats;
  when the data is in (and never sooner than 0.7s, so it does not flash) the page closes over
  the mark. Only a pull shows it: a refresh the app starts by itself is silent. With Reduce
  Motion the dot does not beat and the page closes at once.
  - **iPhone:** the list's own rubber band does the pulling, read on the UI thread, so the
    distance and resistance are the system's.
  - **Android** has no rubber band to read, and the **web** no pull gesture: both keep the
    platform control (Android's tinted green on the surface colour). The company and report
    pages also keep the platform control.

## Loading, empty and not loaded

These moments are set like the rest of the page: straight on it, flush with the gutter, no icon
and no box (`src/components/StateViews.tsx`, `src/components/Skeletons.tsx`).

- **A line and a dot.** Above the label of an empty, not-found, offline or failed state sits
  one small drawing in the app's own motif, 18pt tall, that moves a little (`StateMark`,
  `src/lib/stateMark.ts`). It is decoration: screen readers skip it, and the words say
  everything.
  - **Nothing yet** (an empty list, the empty Watchlist): a level line with the logo's green
    dot at its end. The dot swells slightly and lets go of a ring, every 1.1s.
  - **No match** (a search or filter that found nothing): the line draws itself and ends in
    a hollow ring. Once, 0.7s.
  - **Offline:** the line is three dashes that light one after another, as if searching, and
    the ring is hollow. A 1.2s loop.
  - **Not loaded / something broke:** the line draws itself and breaks, the second half a
    step lower. Once, 0.64s.
  - Inside a section (a compact row) the drawing is a size smaller. No loop runs longer than
    1.2s, everything runs on the UI thread, and with Reduce Motion the finished drawing is
    simply shown.

- **Loading** is a skeleton in the shape of what is coming, so nothing jumps when it arrives:
  a lead (label, sentence lines, byline, chart), list rows, filing rows (meta line, two lines
  of headline, facts), Home's tile shelf, the Earnings rows, the calendar's wall
  of logos, watchlist panels, the company page (name, price, sentence, chart, range pills,
  stats), an insider's profile and a report. Skeleton blocks breathe slowly, and stay still with Reduce Motion. The
  one moment with no known shape, restoring the session, is a mono label over a short brass
  rule that breathes.
- **Empty** and **not loaded** are a brass label in sentence case ("Nothing yet", "No match",
  "Not loaded", "No connection"), a serif sentence ("No insider trades yet.", "You're
  offline."), one line of detail in the caption face, and at most one ink pill ("Try again",
  "Show every company").
- **A page that starts empty shows what it will hold** (`ExamplePreview`, `src/components/
  Examples.tsx`). The empty Inbox and the empty Watchlist open with a faded glimpse of
  themselves under a brass-outlined "Example" label: the inbox's day with an insider buy, a
  cluster buy (with its gold edge) and a set of results; a watched company's panel with its
  price, its two months with an insider's buy on the line, and two notes. The companies are
  made up (Acme, Northwind) and drawn with the app's monogram, never a real logo or a real
  person; nothing in it is tappable, it fades into the page at its foot, and screen readers
  hear "Example, not real data:" and what it shows. Then one sentence and one primary button
  ("Open the Watchlist", "Add a stock"). Lists that are empty because of a filter keep the
  plain state: there the list exists and the filter is the reason. Being offline is told apart from a server error. A first load that cannot start
  without a connection says "You're offline." instead of a skeleton that never ends, and
  resumes by itself.
- Inside a section of a longer page (one part of a company page, one shelf on Today) the same
  words sit in one row with a small "Try again" on the right. If nothing on Today loaded, it
  says so once, not once per section.
- **A screen that throws** while drawing is caught: "This screen couldn't be shown." with
  "Start again", which returns to Today.
- **Offline** is a small raised pill (no outline) above the tab bar in the page's own colours: "OFFLINE ·
  SHOWING SAVED DATA", then "BACK ONLINE" for a moment. A note, not an alarm.

## When data is old

The backend fills the database on schedules, and a schedule can stall. The app says so quietly
and never pretends (`src/lib/freshness.ts`, `UpdatedLine` in `ui.tsx`):

- A quiet line in the Small role, muted, with no dot, "Updated Oct 28, 16 days ago", appears
  above the lead on Insiders and Filings, under the story on Today ("Insider trades updated ...") and under the Watchlist
  lead ("Prices updated ..."). The company page's change note ends "as of Oct 30". It is a fact
  in the label face, not a banner, and it is not drawn at all while the data is fresh. Weekends
  never count: a Friday filing is current on Monday.
- Earnings › Just reported keeps every company whose date has passed. Until its numbers
  arrive its row shows the estimate over "EPS est. · pending", the calendar tile says "Pending",
  a mono line counts "RESULTS IN FOR 12 OF 78", and the calendar's sentence never counts a
  missing result as a miss. This week no longer lists a past date as upcoming.

## Frosted bars

On an iPhone the tab bar and a pushed screen's header are frosted (`FrostedFill`,
`src/components/Frosted.tsx`, `src/lib/frost.ts`, with tests): the page scrolls on under them and
shows through a blur (expo-blur, the system's own) behind the bar's tint at 90% (`frost`: the page
colour in dark, the card colour on paper), with the bar's hairline of light (dark) or shadow
(paper) where it meets the page.

- **AA whatever passes.** The tint is strong on purpose: the tests lay it over the worst patch
  the blur can make (half the brightest thing the page holds, a white logo on the dark page or
  ink on paper) and every label on a bar still holds 4.5:1 (tab labels at rest, the title and
  buttons at 7:1, the green and red of the header's live price).
- **Nothing hides under them.** Each tab's list runs past the tab bar by its height
  (`useTabBarSpace`); a pushed page's scroll view starts under the header with the system's
  own inset (`contentInsetAdjustmentBehavior="automatic"`), and what does not scroll (a
  skeleton, an error) starts below it (`useHeaderSpace`). The company page measures its
  compact header from where the page rests.
- **Android and the web keep solid bars** (a blur there is costly or unreliable), laid out as
  before, so nothing scrolls under them.

## On the phone

- **Safe areas.** Tab screens start below the status bar (`ScreenHeader` adds the inset; Earnings
  pads the whole list so a day heading that sticks never sits under the notch) and end at the
  tab bar, which sits above the home indicator. Pushed screens (company, report, settings,
  alerts) add the home indicator to their bottom space with `useBottomSpace`. Sheets and the buy
  story pad their own top and bottom.
- **Touch targets** are at least 44pt, by size or by `hitSlop` where the drawn control is
  smaller (chips, the Calendar button, quiet-hours choices, the password eye, a name inside a
  row, the settings switches).
- **Screen readers.** Every pressable has a role and a name; tabs, chips and switches say
  their state; a row is one element with its facts in one sentence and its secondary taps
  (share, open the insider or member) as actions; a figure with its label, a status pill
  and a chart's summary are each read as one thing; decoration (logos, sparklines, the glow,
  the notable marker) is skipped. A section's action says its section ("See all: Notable
  trades").
- **The next screen is already on its way** (`src/lib/prefetch.ts`, with tests). When a finger
  lands on a tab in the tab bar, that tab's first read starts (the Insiders feed, the Filings
  feed, this week's earnings), a beat before the tab opens; Earnings fetches its other week once
  the one on screen has loaded, so This week / Just reported never waits; the Leaderboard's read
  starts 1.5s after the Insiders tab draws. Each uses the screen's own key and fetcher, so a
  prefetch is never a second request, and fresh data is never asked for again. Today's own
  reads already fill the Insiders, Filings and Earnings first screens and the Watchlist.
- **Long lists stay light.** Rows are memoised and handed the same tap functions on every
  render (`useBound`), so a row redraws only when its own data changes; day labels are built
  once per list and calendar day; lists render a screen and a half first and the rest in
  small batches, and drop rows that are far off screen; logos and member portraits are
  memoised, ask the device's cache first and remember an address that failed.
- **Text size.** Every `AppText` variant has a cap on how far the phone's text size setting can
  grow it (running text up to 1.4x, the large serif sizes 1.1 to 1.15x, figures and labels 1.25
  to 1.3x), so large text reflows instead of breaking fixed rows. Letters inside logo discs do
  not scale; the company price shrinks to fit one line (see The price).
- **Keyboard.** The sign-in screens move above the keyboard on both platforms and dismiss it on
  drag; the search list scrolls clear of it and dismisses it on drag.
- **Two modes at launch.** The system launch screen follows the phone: an ink mark on paper, or
  a paper mark on the dark page (`app.config.ts`, `assets/splash-icon*.png`). The mark in the
  app (`BrandMark`, the launch hand-off) follows the app's mode.
- **Back.** The Android back button closes every sheet and the buy story.

## Logo

The Keyhole P: a heavy P whose hollow is a keyhole, which is also a lowercase i with a green dot.
The Insider, inside the Pulse. In the app it is ink, paper and green only, never brass
(`KeyholeMark`, `BrandMark`: `assets/mark.png` and `mark-light.png`, a tile the shape of the icon).

**The app icon and the launch screens** (`assets/icon.png`, `adaptive-icon.png`,
`splash-icon.png`, `splash-icon-light.png`, `favicon.png`) are drawn from one SVG of the same
420 by 557 grid by `scripts/brand-icons.mjs` (sharp): the paper P on the warm near-black field
`#0E0D0B`, and there alone the brass accent: a fine brass rim round the keyhole and a warm
brass light falling from the top left of the field. The light launch screen is the ink P on the
cream page with the darker brass rim.

In the app the mark and the name, InsiderPulse, sit in the top-left corner of every tab, on
their own bar with the screen's actions on the right (`BrandBar`; `ScreenHeader` puts the large
title on the line below it, Today puts the dateline there), and in the launch cover, pull to refresh, the sign-in screens and
share cards.

## Logos and monograms

- **Sources.** A company's logo is Finnhub's profile picture, a 1000px square, sharp at every
  size the app draws. A firm's logo is its own site's icon; some sites only publish a 32px
  favicon (TCI, Elliott, Third Point), and no larger one exists at those addresses (checked
  Nov 2026). Berkshire Hathaway's "BH" is Finnhub's own picture for BRK, not the app's letters.
- **Never blown up** (`logoFits`, `src/lib/logo.ts`, with tests). When a picture loads, its
  width is checked against the disc's pixels (size × the screen's scale): under 60% of them
  it would be visibly blurred, so the monogram is drawn instead, and remembered for that
  address. A 96px picture fills a 48pt disc on a 3x phone; a 32px favicon does not.
- **Set, not dropped in** (`LogoDisc`, `src/lib/logoFit.ts`, `src/lib/logoReader.ts`, with tests).
  Finnhub's squares come three ways: a mark on a full colour field (about 72%), a mark on a
  white field (27%, often small in the middle) and a bare mark on nothing (1%). Dropped straight
  into a circle, the second kind is a tiny mark floating in white and a wide wordmark loses its
  ends to the curve. So each picture is read once, shrunk to 40px (Skia, one picture at a time
  between frames, remembered on the device): the colour of its field and the box its mark takes.
  The disc is filled with that field and the picture placed so the mark is centred and spans
  62% of the disc (a wide wordmark up to 86%), its corners inside 88% of the diameter, so nothing
  is cut. A picture whose edge is not one flat colour (a photo) is drawn edge to edge, as before;
  a transparent one sits on white (or on ink, when its mark is light). A picture is never blown
  up past what stays sharp. While a picture is being read its disc is the quiet raised tint, as
  any picture still loading.
- **The frame** (`LogoRing`). Every logo and monogram has a 1px ring in the line colour
  (`logo-ring`: `#2C2924` dark, `#DED5C3` paper) just inside its edge, so a white field meets the
  black page in a soft step and a black field still shows its edge; on the dark page the picture
  is also dimmed a breath (5%), so a white logo is never brighter than the ink. The earnings
  wall's square tiles are set the same way, with their corners.
- **Sizes, one per context**: a row 42, a company page's header 48, a lead's mark 40 to 56 (see
  The hero), a shelf tile 26, a strip 24.
- **The monogram** (`Monogram`), for anything without a picture of its own, or with one too
  small: the letters, which do not grow with the phone's text size, on a quiet disc with the
  logos' ring.
  - **A company**: the ticker's letters (two, or the first of a longer one) in Geist Medium, in
    the secondary ink, on the flat raised tint (`TickerAvatar`).
  - **A firm or a person** (a fund, a stake's filer): its initials in Instrument Serif, in
    brass, inside a fine brass ring on a raised disc lit a little from above (`FundLogo`,
    `StakeRow`).
  - The serif and the brass tell a firm from a stock at a glance; the outer ring is the
    same as a logo's, so a monogram sits in a list of logos as one of the set.

## Do's and Don'ts

- Do lead with a sentence when there is a story to tell.
- Do set every number in the mono face.
- Don't use brass for money, or green and red for anything that is not money moving.
- Don't add a card, border or icon to make something "pop".
- Don't outline a box. Use an elevation step (`lift`), and a shadow only on paper.
- Don't add scores, ratings, gauges or labels like Bullish / Strong: removed on purpose.
- Don't read `colors` outside a component or a `themed()` sheet.
