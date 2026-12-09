# Product

<!-- impeccable:product-schema 1 -->

## Platform

ios

(Expo / React Native, iOS first; Android and web builds exist but the phone is the target.)

## Users

Retail investors, mostly students and young professionals, checking their phone between other things:
on the train, before the market opens, after an earnings call. One hand, a few minutes, often on
mobile data. They know what a stock is and roughly what an insider is; they do not read SEC filings.

## Product Purpose

InsiderPulse turns three public SEC and market data streams into one glanceable app:

1. **What insiders did** — Form 4 open-market buys and sells, live, with the noise (planned 10b5-1
   sales, tax sales, option cash-outs, awards) separated out. Each trade read in detail says in
   one line why it matters, and each insider has a profile with a track record: how each of their
   open-market buys has done so far against the S&P 500, and after 30, 90 and 365 days. These are counts and
   price moves from the app's own records, worded as such; they are not a rating of the person.
2. **What the company had to admit** — each 10-K / 10-Q compared with the previous one: new and
   dropped risk factors, revenue and profit, in plain English with quotes checked word for word
   against the filing.
3. **Who reports next** — the earnings calendar, results against estimates, and whether insiders
   bought in the 30 days before.

Success: a user opens the app, sees something true and specific about a company they care about
within five seconds, and comes back the next day.

## Positioning

Insider trades drawn on the price chart, next to the company's own filing language and its
earnings dates, for the S&P 1500 and Nasdaq-100. Competing apps show one of the three; none
shows an insider's buy as a dot on the line the user is already looking at.

## Operating Context

Senior design project (University of Delaware CISC 498), free-tier infrastructure: Supabase
(database, auth, edge functions), SEC EDGAR, Finnhub free tier (live quotes, earnings, logos),
Massive free tier (daily prices), Claude Haiku for filing summaries. Data arrives on schedules
(Form 4 every 2 minutes; filings, earnings and prices on paused jobs until enabled).

## Capabilities and Constraints

- Universe: about 1,500 companies (S&P 500 / 400 / 600, Nasdaq-100). Nothing outside it is listed.
- **No scores or ratings of any kind.** The team removed the Insider Signal, WISI and Report
  Score on purpose: the app shows facts (dollars, dates, counts, quotes), never a verdict.
- Model-written text (filing summaries, risk titles) is shown as plain text and labelled as AI;
  every quote shown was found verbatim in the filing. Nothing may be invented to fill a gap: a
  section with no data is hidden or says so.
- Price history is end-of-day; the live quote comes from a WebSocket during market hours.
- Free-tier limits: Finnhub 60 calls/min shared with every phone, so the app reads cached data
  from our database wherever possible.
- Must work offline on cached data and show a clear banner when offline.
- Legal: "for educational and analytical purposes, not investment advice" on company and filing
  screens.

## Brand Commitments

- Simple first. The bar is Robinhood, Uber, Airbnb and Tesla: one focal thing per screen, lots of
  space, almost no boxes. When in doubt, take something away.
- Editorial, in two modes: a warm near-black page (#0C0B0A) or warm paper (#F4EFE5), content
  straight on it. Ink is the interactive colour and brass the one accent. Green and red mean money
  moving and nothing else. Direction is always also carried by a sign or word, never colour alone.
- Lead with a sentence: Home's story of the day and list rows read as headlines.
- Three typefaces, each with one job: Instrument Serif for headlines and the big number, Geist for
  labels and controls, Geist Mono for every figure (all bundled).
- Company logos are circles.
- Plain English everywhere ("bought", "sold", "new risk"), no finance jargon in labels.
- Tone: calm and factual. The product never hypes a trade.

## Evidence on Hand

- Live database with 41K+ insider trades, 10 analysed filing reports, 3,000+ earnings events,
  logos for 1,499 of 1,506 universe companies.
- `docs/eval/2026-10-29-filing-reports.md`: 103 of 104 quotes verified across the first ten reports.
- No user research beyond the team; no testimonials or metrics may be claimed.

## Product Principles

1. **Facts over verdicts.** Show the trade, the quote, the number. Let the user judge.
2. **Five-second glance.** Every screen leads with the one thing that changed.
3. **Nothing empty.** No placeholder boxes; sections without data are hidden or explain themselves.
4. **Native first.** It should feel like an iPhone app, not a website in a shell.
