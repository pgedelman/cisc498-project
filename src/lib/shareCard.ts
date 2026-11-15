/**
 * What a share card says: the headline sentence, the key figures, the chart
 * and the small print, built from a trade or a filing report the app already
 * holds. Pure, so the wording is tested; `shareCardDraw.ts` turns it into an
 * image.
 */

import type { InsiderTransaction } from "./api";
import { formatCompactCurrency, formatDay, formatPrice, formatShares, formatShortDay, prettifyName } from "./format";
import { filingLead, type Phrase, phraseText, roleSubject, shortCompany, tradeLead } from "./headline";
import { changeSince, indexOnOrAfter, type Sparkline } from "./prices";
import { type FilingReport, metricChange, pullText } from "./reports";
import { describeTrade, shortRole } from "./signal";

/** The card's size in pixels: 4 by 5, the tallest shape the social feeds show whole. */
export const SHARE_CARD = { width: 1080, height: 1350 } as const;
export const SHARE_SMALL_PRINT = "Not investment advice.";

export interface ShareFigure {
  label: string;
  value: string;
  /** Colours the value: money moving, or a count of new risks. */
  tone?: "buy" | "sell" | "risk";
  /** A second, smaller line under the value: its change on a year earlier ("+11.5%"). */
  note?: string;
  noteTone?: "buy" | "sell";
}

export interface ShareCardSpec {
  kind: "trade" | "filing";
  ticker: string;
  company: string;
  logoUrl: string | null;
  /** The brass line above the headline. */
  eyebrow: string;
  headline: Phrase;
  /** The quiet line under it. */
  byline: string;
  figures: ShareFigure[];
  /** The stock's line with the trade marked. */
  chart: { closes: number[]; markAt: number; kind: "buy" | "sell"; caption: string; footer: string; since: number | null } | null;
  /** A passage in the company's own words. */
  quote: { label: string; text: string; source: string } | null;
  /** Where the facts come from: "From SEC Form 4". */
  source: string;
  /** The same story as plain text, for sharing without the image. */
  message: string;
  fileName: string;
}

const signedPercent = (fraction: number, digits = 1) => `${fraction >= 0 ? "+" : "−"}${Math.abs(fraction * 100).toFixed(digits)}%`;
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export type ShareTrade = InsiderTransaction;

/** A card for one insider trade, with the stock's line when there is one. */
export function tradeShareCard(
  trade: ShareTrade,
  company: { ticker: string; company_name: string; logo_url?: string | null },
  line?: Sparkline,
  now: number = Date.now(),
): ShareCardSpec {
  const story = describeTrade(trade);
  const role = shortRole(trade.owner_title);
  const owner = prettifyName(trade.reporting_owner_name);
  const name = shortCompany(company.company_name, company.ticker);
  const open = story.kind === "buy" || story.kind === "sell";
  const verb = story.kind === "buy" ? "bought" : story.kind === "sell" ? "sold" : null;
  const headline: Phrase = open
    ? tradeLead({ role, kind: story.kind as "buy" | "sell", value: trade.total_value, company: name })
    : [{ text: `At ${name}, ${lowerFirst(roleSubject(role))} ${lowerFirst(story.headline)}.` }];
  const day = formatShortDay(trade.transaction_date, now);
  const byline = [
    owner,
    open ? `${verb} ${day}${trade.price_per_share > 0 ? ` at ${formatPrice(trade.price_per_share)}` : ""}` : `${story.tag} · ${day}`,
  ].join(" · ");

  const figures: ShareFigure[] = [];
  if (trade.total_value > 0 && story.kind !== "suspect") {
    figures.push({
      label: "Amount",
      value: `${story.kind === "buy" ? "+" : story.kind === "sell" ? "−" : ""}${formatCompactCurrency(trade.total_value)}`,
      tone: open ? (story.kind as "buy" | "sell") : undefined,
    });
  }
  if (trade.shares > 0) figures.push({ label: "Shares", value: formatShares(trade.shares) });
  if (trade.price_per_share > 0 && story.kind !== "suspect") figures.push({ label: "Price", value: formatPrice(trade.price_per_share) });
  // The stake figure says what the row says: "+8% stake", "New position", "Sold 13% of stake".
  const stake = story.stakeNote;
  if (stake) {
    const sold = /^Sold (.+)% of stake$/.exec(stake);
    figures.push({ label: "Their stake", value: sold ? `−${sold[1]}%` : stake === "New position" ? "New" : stake.replace(/ stake$/, "") });
  }

  const closes = line?.closes ?? [];
  const markAt = line ? indexOnOrAfter(line.days, trade.transaction_date) : -1;
  const chart = open && closes.length >= 2
    ? {
        closes,
        markAt,
        kind: story.kind as "buy" | "sell",
        caption: `${role ?? "Insider"} ${verb}`,
        footer: `${company.ticker} · ${closes.length > 45 ? "3 months" : `${closes.length} sessions`}`,
        since: changeSince(line, trade.transaction_date),
      }
    : null;

  const who = `${owner}${role ? ` (${role})` : ""}`;
  return {
    kind: "trade",
    ticker: company.ticker,
    company: name,
    logoUrl: company.logo_url ?? null,
    eyebrow: `${open ? `Insider ${story.kind === "buy" ? "buy" : "sale"}` : story.tag} · Filed ${formatShortDay(trade.filing_date.slice(0, 10), now)}`,
    headline,
    byline,
    figures: figures.slice(0, 4),
    chart,
    quote: null,
    source: "From SEC Form 4",
    message: `${who} ${open ? `${verb} ${formatCompactCurrency(trade.total_value)} of ${company.ticker}` : `at ${company.ticker}: ${lowerFirst(story.headline)}`} on ${formatDay(
      trade.transaction_date,
    )}. Seen on InsiderPulse, from SEC Form 4.`,
    fileName: `insiderpulse-${slug(company.ticker)}-${story.kind === "buy" ? "buy" : story.kind === "sell" ? "sale" : "trade"}-${trade.transaction_date}.png`,
  };
}

const FIGURE_LABEL: Record<string, string> = { revenue: "Revenue", net_income: "Net income", operating_cash_flow: "Cash flow", operating_income: "Op. income", cash: "Cash" };

/** A card for one 10-K or 10-Q report: the sentence from its counts, its figures, and the most severe new risk in the company's words. */
export function filingShareCard(report: FilingReport, company: { ticker: string; company_name: string; logo_url?: string | null }, now: number = Date.now()): ShareCardSpec {
  const name = shortCompany(company.company_name, company.ticker);
  const revenue = report.metrics.find((m) => m.metric === "revenue");
  const newRisks = report.risk_factors_unchanged ? 0 : report.counts.new_risks;
  const headline = filingLead({
    company: name,
    form: report.filing.form,
    newRisks,
    removedRisks: report.counts.removed_risks,
    revenueYoy: revenue ? metricChange(revenue) : null,
  });
  const period = [report.filing.fiscal_period, report.filing.fiscal_year].filter(Boolean).join(" ");
  const filed = formatShortDay(report.filing.filed_at.slice(0, 10), now);

  const figures: ShareFigure[] = ["revenue", "net_income", "operating_cash_flow", "operating_income", "cash"]
    .map((key) => report.metrics.find((m) => m.metric === key && m.unit === "USD"))
    .filter((m): m is NonNullable<typeof m> => !!m)
    .slice(0, 2)
    .map((m) => {
      const change = metricChange(m);
      return {
        label: FIGURE_LABEL[m.metric] ?? m.metric,
        value: formatCompactCurrency(m.value).replace("-", "−"),
        note: change !== null ? signedPercent(change) : undefined,
        noteTone: change === null || change === 0 ? undefined : change > 0 ? ("buy" as const) : ("sell" as const),
      };
    });
  figures.push({ label: "New risks", value: String(newRisks), tone: newRisks > 0 ? "risk" : undefined });
  if (report.counts.removed_risks > 0) figures.push({ label: "Dropped", value: String(report.counts.removed_risks) });

  const severity = { high: 0, medium: 1, low: 2 } as const;
  const rank = (i: FilingReport["items"][number]) => (i.change === "new" ? 0 : i.change === "changed" ? 10 : 20) + (i.severity ? severity[i.severity] : 3);
  const passage = report.items
    .filter((i) => i.kind === "risk" && i.change !== "removed" && i.quote && i.quote.trim())
    .sort((a, b) => rank(a) - rank(b))[0];
  const quote = passage
    ? {
        label: passage.change === "new" ? "New risk" : passage.change === "changed" ? "Reworded risk" : "Risk",
        text: pullText(passage.quote ?? ""),
        source: `${name} ${report.filing.form}${passage.page ? `, page ${passage.page}` : ""}`,
      }
    : null;

  return {
    kind: "filing",
    ticker: company.ticker,
    company: name,
    logoUrl: company.logo_url ?? null,
    eyebrow: [company.ticker, report.filing.form, period, `Filed ${filed}`].filter(Boolean).join(" · "),
    headline,
    byline: `${company.company_name} · compared with its last ${report.filing.form}`,
    figures: figures.slice(0, 4),
    chart: null,
    quote,
    source: `From the company's ${report.filing.form}`,
    message: `${phraseText(headline)} ${report.filing.form}${period ? ` for ${period}` : ""}, filed ${formatDay(report.filing.filed_at.slice(0, 10))}. Seen on InsiderPulse, from the SEC filing.`,
    fileName: `insiderpulse-${slug(company.ticker)}-${slug(report.filing.form)}-${report.filing.filed_at.slice(0, 10)}.png`,
  };
}
