---
name: InsiderPulse
description: The Filing. An editorial finance app in two modes (warm near-black, warm paper). Serif headlines that say what happened, a quiet sans for controls, a monospaced face for every figure, one brass accent, and insider trades captioned on the price line.
colors:
  dark:
    background: "#0C0B0A (canvas)"
    surface: "#171613 (card)"
    surface-raised: "#24211D (raised)"
    surface-recessed: "#060505 (recessed)"
    border: "#2A2723"
    text: "#F3EFE7"
    text-secondary: "#B5AFA3"
    text-muted: "#928D83"
    accent: "#D9B26A"
    buy: "#4FD08A"
    sell: "#F2785C"
    warning: "#E9B44C"
  light:
    background: "#F4EFE5"
    surface: "#FFFDF8"
    surface-raised: "#E7E0D2"
    surface-recessed: "#EBE5D8"
    shadow-card: "0 1px 2px rgba(74,58,28,.05), 0 8px 22px rgba(74,58,28,.07)"
    border: "#DDD5C6"
    text: "#1B1815"
    text-secondary: "#5E574D"
    text-muted: "#675F54"
    accent: "#7E5C0C"
    buy: "#0B6F46"
    buy-highlight: "#CDEBD8"
    sell: "#A84118"
    sell-highlight: "#FAE5DB"
    warning: "#7F5800"
typography:
  hero: "Instrument Serif 96/100, digits in cells 0.43em wide, -2 tracking on the rest (the price on a company page)"
  headline: "Instrument Serif 40/44 (Home's story, screen titles)"
  lead: "Instrument Serif 34/38 (the lead sentence under a tab's title)"
  heading: "Instrument Serif 26/32 (section titles)"
  story: "Instrument Serif 22/28 (the insider sentence, report item titles)"
  row-title: "Instrument Serif 19/24 (list rows that read as headlines)"
  row-name: "Geist SemiBold 16/21"
  body: "Geist Regular 16/23"
  caption: "Geist Regular 14/19"
  micro: "Geist Regular 13/17"
  figure: "Geist Mono Medium 15/20 (amounts, prices, stats)"
  mono: "Geist Mono Regular 12/16 (ticker and time under an amount)"
  eyebrow: "Geist Mono Medium 12/16, +0.8 tracking, uppercase (dates, labels, chart footers)"
rounded:
  xs: "6px"
  sm: "8px"
  md: "14px (insets, inputs)"
  lg: "20px (cards)"
  sheet: "24px"
  pill: "999px"
spacing:
  gutter: "24px"
  section: "34px above a heading"
  row: "70px tall, 13px vertical padding"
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
  spring: "damping 28, stiffness 420, mass 0.6 (press, sliding indicators)"
  dot: "damping 24, stiffness 300, mass 0.7 (tab bar dot)"
  sheet: "damping 34, stiffness 330, mass 0.9; closes in 240ms; lets go at 28% of its height or 900pt/s"
  flight: "260 to 340ms (a company's logo travelling from the tapped row to the company page)"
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

- The page is a warm near-black (dark, `#0C0B0A`: tinted, never pure black) or warm paper
  (light). Content sits directly on it.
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
  - **Dark:** each step up is a little lighter and nothing casts a shadow. **Light:** a card
    is the lightest thing on the page and casts one soft, warm shadow (`shadow-card`); the
    tab bar's falls upwards; the offline pill, which floats, casts a slightly deeper one.
    Raised fills on paper are a tone darker than the page, as before.
  - **Hairlines that stay** are dividers inside a list, not outlines: between rows, above a
    day in the calendar, under a table's head, between a buy story's facts, above the page's
    closing line and a sheet's actions. Rings that carry meaning stay too (the focus ring of
    an input, the hollow "closed" dot, a Timeline node).
- **Every colour used for text holds 4.5:1 (WCAG AA) on all four steps, in both modes**, and
  on the tints text can sit on (a fresh row's green, a money colour on its own tint). The
  tests compute it from the tokens (`theme.test.ts`). To get there the paper palette was
  deepened: `text-muted` `#675F54` (5.5:1 on the page; it was 4.7:1 and 4.1:1 on a raised
  fill), brass `#7E5C0C` (5.4:1; was 4.3:1), green `#0B6F46`, amber `#7F5800` (5.6:1; was
  4.1:1), and tab labels at rest `#736C60` (5.1:1 on the bar; was 3.5:1). Dark `text-muted`
  is `#928D83` (4.9:1 on a raised fill; was 4.49:1) and tab labels at rest `#858076` (4.6:1;
  was 3.75:1). Only `textFaint` is under 4.5:1, on purpose: it is for marks (chevrons,
  leaders, sparklines), never for text.
- **Ink** (the text colour) is the interactive colour: buttons, selected chips, the range pill.
- **Brass** is the one accent and marks things that are not money: small-caps labels, the current
  tab's dot, the tab underline, the watchlist star.
- Green = buying / up, red = selling / down. They colour amounts, price moves, chart lines and
  trade dots, and nothing else. Direction is always also carried by a sign or a verb.
- **The red is a soft red-orange**, not an alarm red: `#F2785C` in dark (7.1:1 on the page,
  6.6:1 on a card, 5.8:1 on a raised fill) and a burnt `#A84118` on paper (5.3:1 on the page,
  6.0:1 on a card, 4.6:1 on its own tint over the page). Tests hold both to 4.5:1 for text.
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
- The key number in a headline is green in dark mode. In light mode it stays ink with a pale
  green highlighter stroke under it (`buy-highlight`), because green text on paper reads weaker.
  A sale is marked the same way in red, and a count of new risks in amber.
- Amber marks a new risk only.
- **Sector colours** (`sectorColor` in the theme) are the one categorical palette: eleven
  identity colours for a fund's sector bar, its legend swatches and the tint of the position
  map, and nowhere else. Related sectors share a hue in two depths (the two consumer
  sectors, energy and materials, health care and utilities, technology and industrials,
  financials and real estate), "Funds & other" is a neutral, and "Unclassified" has no
  colour: it is drawn hollow. They are never text and never the only cue: each sector is
  named beside its share. Every one holds 3:1 on the page and on a card in both modes, and
  the page's text holds 4.5:1 on a map block washed with any of them (`funds.test.ts`).
  Eleven hues cannot all be told apart by every reader, which is why the name is always
  there. None of them is the money green, the red or the brass.

## Typography

Three typefaces, each with one job (bundled in `assets/fonts`, all OFL):

- **Instrument Serif** for anything that is read as a sentence or a title: Home's story, screen
  titles, section headings, the company price, headline rows.
- **Geist** for running text, names and controls. Regular, Medium and SemiBold; nothing is bold.
- **Geist Mono** for every figure, ticker, date line and small-caps label, so numbers line up and
  update without shifting.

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
  the small-caps note ("PAST 3M", "TODAY", "AT CLOSE") and, at the right, the Live or
  market pill. When the line is too narrow for all three (a small phone), the note or the
  pill moves to a second line whole.
- The skeleton's price block takes the same 100pt, so nothing moves when the price arrives.

## Layout

- 24pt gutter. 34pt above a section heading. Rows are 70pt with a 42pt logo disc, separated by a
  hairline that runs gutter to gutter. Insider feed rows are taller (three lines) to hold their
  chart.
- **No cards by default.** A filled box is allowed only for a real container: a shelf tile, a
  chip, an input, a quote, a day in the earnings strip.
- **The card system** (`card` in the theme, `Card` and `cardStyle` in `ui.tsx`). There are two
  filled boxes and no others, both the card step with no border (on paper a card also casts
  the card shadow; an inset does not):
  - a **card** stands by itself: 20pt corners, 16pt padding. Today's tiles (Notable trades,
    Reporting this week), the Earnings headliners, the import box in Search, settings groups.
  - an **inset** sits in the flow of a page or inside a card: 14pt corners, 14pt padding. A
    quote from a filing, a day in the Earnings strip, the note on a guest's Watchlist.
  - Cards in a shelf are 10pt apart. A share card is an image, not a card: it keeps its own
    drawing.
- **Corners** come from `radius`: 6 for a small tag (the form badge), 8 for a control inside a
  control, 14 for insets and inputs, 20 for cards, 24 for the top of every sheet, a pill for
  buttons and chips. No other values.
- **Rhythm.** Everything hangs off the 24pt gutter and one vertical scale: 34 above a section
  (settings groups included), 24 above a day label inside a list, 16 between a heading and
  what it introduces, 12 inside a row, 8 between a label and its line.
- **One small-caps label.** Every label that names a group is the mono `eyebrow`: section
  eyebrows, day labels in Insiders and Earnings ("MON, NOV 16" on the left, "4 REPORTS" on the
  right), Settings and Alerts group titles, the end of a list ("YOU'RE ALL CAUGHT UP").
- **Nothing is cut mid-word where a second line fits.** A row's detail line may run to two
  lines (a trade's date, shares and stake; a Timeline detail; a quote's source). In a feed row
  the name is its own link: when the name and what follows do not fit on one line, what
  follows moves to the next line whole.
- **No orphans.** The serif sentences (headline, lead, display, story) and lead bylines bind
  their last two words with a no-break space, so a line never ends in one short word
  (`bindLast` in `src/lib/format.ts`).
- **One lead per screen.** Home: the story of the day (headline, byline, the stock's line with
  the buy marked). Company: the price, then one sentence on what insiders did in the past year.
  Insiders, Filings and Watchlist each open with their own lead above the list (see Screens);
  Earnings leads with the list itself. A lead is a brass small-caps label, a serif sentence
  (`lead`, 34/38) with its key number marked, and a quiet byline (`src/components/Lead.tsx`).
- Charts are full-bleed, edge to edge.
- Every tappable thing is at least 44pt tall.

## Screens

- **Today (Home).** A mono date line with, under it, one quiet line on the market ("Market
  open, closes in 2h 14m"; see Market hours), search and account, then the ticker tape (see
  The tape). When something
  is new at a watched company since the last visit, a strip sits above the story: a brass
  small-caps "SINCE YOU WERE LAST HERE" with how long ago, and one row of chips (logo, ticker,
  "CEO bought $1.0M", "New report, 1 new risk", "Beat expectations"), each opening the company
  or the report. It is absent on the first run and when nothing is new; the time of the last
  visit is kept on the phone (`src/lib/lastVisit.ts`), and a visit ends after half an hour
  away. Then the story of the day, swipeable through the week's biggest buys, with the
  company's logo beside its label and, under the byline, one line on how the purchase
  compares with what the insider already held ("It added 8% to their stake, now 9,850,000
  shares."), from the filing's own share counts; tapping opens the full-screen buy story.
  The Watchlist shelf follows the order and pins set on the Watchlist tab. Then
  shelves, alternating tiles and rows so the page does not read as one long list: Notable
  trades (tiles), Watchlist (rows), Reporting this week (tiles: logo and ticker, the day in
  the serif as "Today", "Tomorrow" or "Mon", when and how big, the EPS estimate, and a green
  "1 insider bought" when insiders bought in the 30 days before; up to eight, swiped
  sideways), New filings (rows) and Just reported (rows). Every company on Today carries its
  logo: the story, the chips, both tile shelves, every row and the tape. The page ends with a
  hairline, the mark beside "INSIDERPULSE" and one line: "From SEC filings and market data.
  For education and analysis, not investment advice."
- **Company.** Mono ticker in the bar; the logo, name and industry; serif price; mono change; the insider
  sentence (replaced by the trade's details while scrubbing the chart); chart, range pills,
  legend; a mono stats grid; then the Timeline, insider trades, buying vs. selling, earnings
  and the latest filing. The Timeline merges the past year's open-market trades (one entry
  per day and direction), earnings and the latest filing, newest first, with the next
  earnings date leading: a rule down the left with a green or red dot where money moved and
  a ring otherwise, the day and a brass tag, a serif line ("The CEO bought $1.0M") and a quiet
  detail. Six show; the rest open in place. An entry opens what it refers to: the Form 4 on
  EDGAR, the report, or the section further down. It uses only what the page already loads
  (`src/lib/timeline.ts`). The page's last section, after the latest filing, is **Congress
  trades**: one sentence ("14 members of Congress traded it: 7 bought, 11 sold."), then who,
  "R-FL", what they did and when, and the range; five show and the rest open in place; a name
  opens the member. It is absent while loading, when it failed, and while Congress trades are
  not switched on; nothing above it moved. Before it sits **Held by funds**: one sentence
  ("Three of the funds the app follows hold it: one bought more or opened a position, one
  sold in the latest quarter."), then each fund with its logo, the stock's weight in its
  portfolio, the value, the change in share count and the two dates; a fund that sold out in
  its latest quarter comes last; a row opens the fund. It is absent when no followed fund
  holds or just sold the stock, and under the same conditions as Congress trades.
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
- **Insiders.** Text tabs with a brass underline and the live status beside them, filter chips,
  then the lead: the biggest open-market trade among the latest filings in the current filter,
  sales included ("A 10% owner sold $45.8 million of Talos Energy."), with the stock's three
  months and the trade marked "Sold here". Under it, small-caps day labels and rows written as
  headlines ("Caterpillar director buys") with who and their stake change, the amount and
  "CAT · 2H". Each row carries the stock's last three months as a small grey line under
  the amount with the trade as a green or red dot, so a buy on a dip or a sale at a peak shows
  at a glance; lines load as rows come into view, and a trade older than the line has no dot.
  When two or more insiders of one company trade the same way within four days (among the
  rows loaded), they are one row ("Three Accenture insiders buy", the total, a count on the
  logo, every trade as a dot) that opens in place to the individual trades, each the usual
  row (`src/lib/clusters.ts`, `ClusterRow`). The Leaderboard leads with the company at the top ("One insider put
  $1.2 billion into Republic Services."), who is next, and its line with the last trade marked.
  - **Congress** is the tab's third view, beside Live trades and Leaderboard: the stock trades
    members of the House report (`CongressScreen`). Everything about Congress lives in this
    tab; no other tab carries it. One row of chips that combine (Buys, Sells · Democrats,
    Republicans · $15K+, $100K+, $1M+; see Controls), then the lead: the trade in the highest
    range among the reports of the past 30 days ("Nancy Pelosi's spouse bought $1 million to
    $5 million of Bloom Energy."), a byline with party, seat, the day of the trade and how long
    the report took, and the stock's three months with the trade marked. Under it, day labels
    by the day the report was filed ("FILED THU, NOV 12") and rows: a serif headline ("Taylor
    buys Broadcom") with the range in green or red ("$1K–$15K"), the member's name as a link
    with "R-OH" and whose account it was when not their own ("spouse"), the stock's small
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
      "NOT SWITCHED ON YET / Congress trades aren't switched on yet." No chips, no sample rows.
    - The live status and the info button now sit at the right end of the title's line (they
      shared the tab row when it held two tabs).
  - **Funds** is the tab's fourth view: what a short list of large, concentrated investment
    firms report each quarter on SEC Form 13F (`FundsScreen`). Two chips order it (Largest,
    Most changed). A small-caps line says where the quarter stands ("FORM 13F · 9 OF 27 HAVE
    FILED Q3 2026 · THE REST SHOW THE QUARTER BEFORE"), then the lead: the largest single move
    among the funds that have filed the newest quarter ("Northgate Capital opened a $4.2
    billion position in Apple."), with the firm's logo, who runs it and the two dates. Rows:
    the firm's logo, its name in the serif and its reported value; who runs it and how many
    positions; the quarter in a few words ("Opened 2, sold out of 1 · biggest new Apple") with
    its three largest positions as overlapping logos; and a mono line of its own, "AS OF SEP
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
- **Fund** (pushed from the Funds view, a company's Held by funds, or search). A mono "FUND ·
  13F" in the bar with the info button; the firm's logo, its name in the serif, who runs it
  and one line on what it is; in brass "HOLDINGS AS OF SEP 30, 2026 · FILED NOV 14" and under
  it how old that is; one sentence in the story size ("Reported $305.7 billion in 17
  positions. The ten largest are 90% of it."); chips for the quarters on record, newest
  first. A mono grid of six (reported value, positions, the largest position, how much of
  last quarter was kept, options listed, filed). Then:
  - **Portfolio**: the position map (see Charts).
  - **Sectors**: one bar and a list (see Charts); "96% CLASSIFIED" beside the heading says
    how much of the value has a sector. Tapping a sector filters the list below.
  - **Concentration**: three bars, the largest one, five and ten positions.
  - **Reported value**: the app's line over the quarters on record with the quarter on
    screen as a dot, and a line saying it is not a return.
  - **This quarter**: against the quarter before, in four small-caps groups (New positions,
    Sold out of, Added to, Reduced), three rows each and the rest opening in place. With no
    earlier quarter on record it says so and claims nothing.
  - **All holdings**: every long position, with a search field and three chips (Weight,
    Change, A to Z): the logo, ticker and name, shares and sector on a mono line, the weight
    over the value, and the change as a small signed tag. A holding whose own insiders bought
    on the open market in the last 90 days carries a green "2 insiders bought in 90 days"
    (newest quarter only). A holding with no ticker is shown under its filed name,
    "Unclassified". **Options** follow under their own heading, then the links to the
    original filings on EDGAR and what a 13F leaves out.
  - A fund followed by name (ARK, Bridgewater) carries an inset saying why its list reads
    differently.
- **Member of Congress** (pushed from a name in the Congress view, a company's Congress
  trades, or search). A mono "CONGRESS" in the bar; the name in the serif; "Democrat ·
  California's 11th district"; one sentence in the story size with its counts marked
  ("Reported eight stock buys and eight sales. Typically files 24 days after trading."). A
  mono grid of six: stock buys and sales (the count in the label, the total as a range),
  the typical filing delay (the median), how many were reported after the law's 45 days,
  other assets (options, bonds, funds: listed, tagged, never counted as stock), the latest
  report. **Most traded**: the usual stock rows with "1 buy · 1 sale · last Jan 16" and the
  total range, five at first. **Original filings**: one row per report with the day, how many
  trades it holds and the Clerk's number, each opening the PDF. A report filed on paper is a
  scanned image: its row says so, and a note says its trades are not in the lists.
  **Every trade**: newest first, "Bought Apple", the day, the account, the delay, the range,
  and a tag for anything that is not a plain stock. A trade dated after its own report (a
  typing slip in the filing) is shown as filed, with no delay.
- **Insider** (pushed from a name). A mono "INSIDER" in the bar; the name in the serif; where
  they file, one row per company with its logo ("Director at Salesforce"), each opening the
  company; then one sentence in the story size with its count marked ("Bought five times since
  July 2026. The stock was higher a month later after four of them."). It talks about the
  longest window at least half of the buys are old enough for, and says "Too soon to say"
  when none is. A mono grid: open-market buys and sales (how many, how much), routine
  filings, on record since. **Track record**: three columns (1, 3, 6 months) with the average
  move in the serif and "higher 3 of 4" under it, then one row per buy (a day's lots are one
  buy): the day, the ticker and the amount, and the stock's move after each window in the
  mono face. A window that has not ended, or has no stored closes, reads "not yet" in grey:
  never a zero, never in an average. When nothing can be measured, the section is one line
  ("Nothing to measure yet.") with the day the first result needs prices for. Six buys show;
  the rest open in place; a row opens the company. **Every filing**: the usual trade rows,
  newest first, saying what was traded instead of repeating the name, with the
  why-this-matters line; each opens the company. The page ends by saying what the records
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
  page), and three figures with their change. A sorted list (New risks, Growing, Shrinking)
  leads with its first row. Tapping opens the report, already loaded. Each row's headline opens
  with a one-word, small-caps description from the report's own counts: MORE RISK (more risks
  added than dropped, amber), SHRINKING or GROWING (revenue against a year earlier, red or
  green), FEWER RISKS or STEADY (grey). It restates a fact; it is never advice
  (`filingVerdict` in `src/lib/reports.ts`).
- **Report.** Set as an article. A brass line (form, period, filed), a large serif headline
  built from the counts with its numbers marked, a byline row with the logo that opens the
  company, the facts line, then the AI summary: its first sentence as a serif standfirst and
  the rest in a column with the period's figures in a rail beside it. The most severe new risk
  is pulled out large in the company's own words with its page; a second passage (a positive)
  follows the revenue and profit bars. Then the Risks / Positives / Numbers tabs, the EDGAR
  link and the notes, as before.
- **Watchlist.** The owner's own page. A sentence on the last close ("Two of your four stocks
  rose. Palantir moved most, up 3.05%.") and a line counting what changed. Each company is a
  panel: the usual row, its two months edge to edge in the colour of its direction with insider
  buys and sales as dots, the move over the window, and plain lines tagged INSIDER, EARNINGS and
  FILING. Under the sentence a mono line sums the day ("2 ROSE · 2 FELL · AVERAGE
  +0.47%"; no dollars, the app holds no positions) beside a small reorder button. That button
  turns the page into compact rows with a star and a handle: dragging a handle lifts the row
  and the others step aside (gesture-handler and Reanimated, `ReorderList`), a star pins the
  company to the top, and "Done" returns to the panels. Swiping a panel right pins or unpins
  it too; a pinned panel carries a brass star. Order and pins are kept on the phone per
  account (`src/store/watchOrderStore.ts`), not on the backend. Swipe left or long-press
  removes, with undo. An empty list says what the page will do,
  offers "Add a stock", and lists three companies insiders are buying, one tap from followed.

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
  small-caps labels. Typing replaces both with results, which now carry logos. From the
  header's search, a name also lists matching **Funds** (logo, name, who runs it, reported
  value) and **Members of Congress** under the companies (name, party and seat, how many
  trades they reported); a row opens the fund or the member.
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
- **Edges** fade into the page colour over 34pt.
- **States.** Four short skeleton bars while loading; if nothing loads the line is absent.
- **Screen readers** get one sentence ("Markets: S&P down 0.54% ... Your watchlist: ...")
  instead of every moving quote.

## Share cards

A trade or a filing report can leave the app as an image (`src/lib/shareCard.ts` for what it
says, `src/lib/shareCardDraw.ts` for the drawing, `ShareCardSheet` for the sheet).

- **The card** is 1080 by 1350 (4:5), drawn with Skia in the app's own type and colours, in
  the mode the app is in. From the top: the company's logo beside a brass small-caps line
  ("INSIDER BUY · FILED NOV 12"); the sentence in the serif with its key number marked as in
  the app (green or red in dark, a highlighter stroke in light); a quiet byline; then, for a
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
  four days; it is their first buy in three months or more; it is their largest of three or
  more; it changed their stake by a fifth or more, or opened a position; it is larger than
  their one earlier buy; it is their first on record.
- **Honest about the past.** The database only goes back so far, so every claim about history
  says "in the app's records" and nothing claims a first ever. A fund and its general partner
  filing the same trade count as one buyer.
- **Where.** The buy story: a brass small-caps "WHY THIS MATTERS" (grey "ROUTINE FILING" for a
  routine one) over one sentence, between the move since the buy and the facts; its pages now
  scroll, so nothing is cut on a small phone. The company Timeline: a third quiet line under a
  single insider's entry, in fewer words ("One of three who bought within days."); "first on
  record" and stake changes are left out there, because they would repeat down the list or
  restate the line above. A company's Insider trades: only the routine line, under routine
  filings. The insider profile's list of filings, where "their largest" has to hold against
  later trades too. Feed rows carry no note: they are dense already.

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

1. **Text tabs** switch what a screen shows. The current tab is ink with a brass rule that slides.
2. **Chips** filter the list under them. The selected chip is ink.
3. **Range pills** on the chart: mono labels, one ink pill that slides.
   Where filters combine (the Congress view), the chips sit in small groups set apart by a
   wider gap; one chip per group at most, and tapping the chip that is on turns it off
   (`ToggleChips`). Nothing selected means everything.
4. A compact **segmented toggle** sits beside a section heading for a two-way switch.
5. The **tab bar** is five words; the current one is ink with a brass dot above it. The dot
   slides between tabs.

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
- **A fund's position map** (`PositionMap`, `mapLayout` in `src/lib/funds.ts`): a treemap,
  edge to edge and 236pt tall. Each of the fourteen largest positions is a block whose area
  is its share of reported value, washed with its sector's colour with a 3pt stripe of the
  full colour down its left edge; everything else is one strip down the right edge. A roomy
  block carries the logo, the name in the serif and the weight; a smaller one the ticker and
  the weight; one too small for text carries none. Blocks are 2pt apart. A block at least
  44pt each way opens its company. It is drawn with views, not on a canvas, so each block is
  its own touch target and has its own sentence for a screen reader.
- **The sector bar** (`SectorBreakdown`): one 14pt bar split by share of reported value,
  segments 2pt apart, largest first and "Unclassified" last and hollow; under it each sector
  on a 44pt row with its swatch, its name and a percentage in the mono face. The
  percentages are rounded so they add up to exactly 100.0. Five show; the rest open in
  place. A tapped sector is marked and dims the others in the bar.
- **Fund charts move once.** The map's blocks fade in one after another, the sector bar and
  the concentration bars grow from the left in 700ms, and the value line draws itself in;
  nothing with Reduce Motion.
- Sparklines in rows are grey: the number beside them carries the direction.
- On the web, sparklines draw on 2D canvases (a page allows only a few WebGL canvases).

## The market's mood

Behind the top of Today there is a very quiet light whose tone is the market's day
(`MoodGlow`, `src/lib/mood.ts`, with tests). It is read from the three indexes already on the
tape, so it costs no request and never disagrees with the numbers under it.

- **Green** when the indexes' average move is up, the app's **red-orange** when it is down,
  **brass** when the day is flat (under 0.15% either way), when the closes are from an older
  session ("CLOSE OF OCT 28"), or when nothing has loaded.
- **Quiet.** An ellipse of colour centred on the top edge, falling to nothing 360pt down. At
  its brightest point it is 7% in dark and 4.5% on paper, rising with the size of the move
  to 14% and 9% on a 1.5% day. The tests blend the strongest glow into the page and check
  every text colour still reads at 4.5:1 on it, in both modes.
- **Motion.** It fades in once, breathes between 72% and 100% over 5.2 seconds while Today is
  in front, and cross-fades when the tone changes. Still with Reduce Motion; still when
  another tab is in front.
- Decoration only: screen readers skip it (the tape says the same in words).

## Rare, large events

A few rows deserve a second look, and say so (`src/lib/notable.ts`, with tests). The rule is a
fact read off the filing, never a score:

- an insider's **open-market purchase of $10 million or more**;
- **three or more insiders** of one company buying within four days, $1 million or more
  between them, or any group of buyers reaching $10 million together;
- a **stock trade a member of Congress reported in a range starting above $500,000**.

It fires seldom: on the app's own records (Oct 2025 to Nov 2026) 155 of the 5,300 rows of
the Key trades feed, about 1 in 34, and 16 of 3,165 Congress stock trades, about 1 in 200.
A sale by an insider never qualifies, routine or not; awards, exercises, plan trades and rows
with an implausible price are not open-market purchases, so they never do either.

- **The marker** (`NotableTag`) is a 6pt brass diamond and two words in the small-caps label
  face above the row's headline: "LARGE BUY", "CLUSTER BUY", "LARGE TRADE". Brass, because it
  is a label and not money. On a Notable trades tile there is room for the diamond only.
- **The entrance** (`NotableSheen`). The first time such a row is shown in a run of the app,
  one soft band of brass light crosses it, 900ms, after the row has risen into place; then
  the view is removed. Scrolling back, refreshing or filtering does not replay it. Nothing
  with Reduce Motion.
- **Screen readers** hear why as the end of the row's own label ("Notable: an open-market
  purchase of $10 million or more").
- This is the one exception to "don't add a marker to make something pop": it is rare by
  rule, and it states a fact.

## Numbers and words

Price moves are signed with a true minus ("+1.24%", "−0.76%"). Dollar amounts carry a sign
("+$3.0M"). Headlines spell amounts out ("$48.2 million") and drop legal suffixes from names
("Coca-Cola", not "Coca-Cola Co"). Small counts are words ("Seven insiders"). The wording of
every headline, lead and watchlist note lives in `src/lib/headline.ts`, with tests.

## Motion and touch

One tempo, kept in `motion` in the theme: 180ms for small changes, 260ms for a row opening in
place (`Collapsible`), 460ms for an entrance with
40ms between rows, 700ms for a chart drawing in, 520ms for it changing range, and three springs (press and sliding indicators, the tab
dot, sheets). None of them bounces. With Reduce Motion everything lands instantly.

- **Entrance.** The first time a screen is shown, its lead and first rows fade up into place
  one after another (`useEntrance` and `Rise` in `src/components/Rise.tsx`). It happens once per
  screen per run: rows that mount later while scrolling, paging, filtering or refreshing simply
  appear. Company and report pages do the same with their header.
- **Nothing cuts: the logo travels** (`HeroFlight`, `src/lib/heroFlight.ts`). Opening a company
  from a row, tile, chip or the tape lifts its logo off the place that was tapped and flies it
  to the logo at the top of the company page (28pt, before the name) while the page arrives
  underneath: 260 to 340ms, one eased straight line, shrinking or growing evenly.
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
- **Tab bar.** There is one brass dot and it travels: changing tab springs it to the new word.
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
- **Numbers** roll to their value when they load (the price, the amount in a buy story).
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
  of headline, facts), Home's tile shelf, the Earnings day strip and rows, the calendar's wall
  of logos, watchlist panels, the company page (name, price, sentence, chart, range pills,
  stats), an insider's profile and a report. Skeleton blocks breathe slowly, and stay still with Reduce Motion. The
  one moment with no known shape, restoring the session, is a mono label over a short brass
  rule that breathes.
- **Empty** and **not loaded** are a brass small-caps label ("NOTHING YET", "NO MATCH", "NOT
  LOADED", "NO CONNECTION"), a serif sentence ("No insider trades yet.", "You're offline."),
  one line of detail in the mono face, and at most one ink pill ("Try again", "Show every
  company"). Being offline is told apart from a server error. A first load that cannot start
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

- A small-caps mono line, "UPDATED OCT 28, 16 DAYS AGO", appears above the lead on Insiders
  and Filings, under the story on Today ("INSIDER TRADES UPDATED ...") and under the Watchlist
  lead ("PRICES UPDATED ..."). The company page's change note ends "AS OF OCT 30". It is a fact
  in the label face, not a banner, and it is not drawn at all while the data is fresh. Weekends
  never count: a Friday filing is current on Monday.
- Earnings › Just reported keeps every company whose date has passed. Until its numbers
  arrive its row shows the estimate over "Results pending", the calendar tile says "Pending",
  a mono line counts "RESULTS IN FOR 12 OF 78", and the calendar's sentence never counts a
  missing result as a miss. This week no longer lists a past date as upcoming.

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
The Insider, inside the Pulse. Ink, paper and green only; never brass. `assets/icon.png`,
`adaptive-icon.png`, `favicon.png`, `mark.png`, `mark-light.png` and the two splash images are
exported from the same drawing.

In the app the mark and the name, InsiderPulse, sit in the top-left corner of every tab, on
their own bar with the screen's actions on the right (`BrandBar`; `ScreenHeader` puts the large
title on the line below it, Today puts the dateline there), and in the launch cover, pull to refresh, the sign-in screens and
share cards.

## Fund logos

A fund's logo is its firm's own site icon on a white disc (`FundLogo`). A firm without one,
or whose picture does not load, gets its initials in the serif on a raised disc: a monogram,
so it reads as the firm's mark and not as a missing picture. Company logos use sans letters,
which tells a firm from a stock at a glance.

## Do's and Don'ts

- Do lead with a sentence when there is a story to tell.
- Do set every number in the mono face.
- Don't use brass for money, or green and red for anything that is not money moving.
- Don't add a card, border or icon to make something "pop".
- Don't outline a box. Use an elevation step (`lift`), and a shadow only on paper.
- Don't add scores, ratings, gauges or labels like Bullish / Strong: removed on purpose.
- Don't read `colors` outside a component or a `themed()` sheet.
