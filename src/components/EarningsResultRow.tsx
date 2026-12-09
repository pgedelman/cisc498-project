import { memo } from "react";
import { type EarningsEvent, earningsOutcome, formatEps } from "../lib/earnings";
import { formatSurpriseHeadline, hourWords, type Reaction, reactionWords, revenueOutcome, revenueWords } from "../lib/earningsInsight";
import { formatCompactCurrency } from "../lib/format";
import { shortCompany } from "../lib/headline";
import { colors } from "../theme";
import { AppText } from "./AppText";
import { StockRow } from "./StockRow";

const TONE = () => ({
  beat: { word: "Beat", by: "Beat by", under: "beat est.", color: colors.buy },
  miss: { word: "Missed", by: "Missed by", under: "missed est.", color: colors.sell },
  inline: { word: "In line", by: "In line", under: "vs est.", color: colors.textSecondary },
});

/**
 * A result in Just reported, in the same style as every earnings row: the
 * ticker in bold, the company and when it reported under it, and at the
 * right the one headline number ("143%", in green for a beat or red for a
 * miss, the row's only colour) over a small "beat est.". What it means sits
 * in one muted line: the EPS against its estimate, "Revenue beat by 6.0%"
 * and, when closes exist, "Stock fell 6.2% the next day". Real numbers only:
 * a part with no data is left out, never filled in.
 */
export const EarningsResultRow = memo(function EarningsResultRow({
  event,
  reaction,
  when,
  onPress,
}: {
  event: EarningsEvent;
  /** How the stock moved on the report, from stored closes. */
  reaction?: Reaction | null;
  /** When in the day it reported, on the second line ("After the close"); null when a heading above says it. */
  when?: string | null;
  onPress: () => void;
}) {
  const outcome = earningsOutcome(event);
  if (outcome === "pending") return null;
  const tone = TONE()[outcome];
  const noEstimate = event.eps_estimate === null;
  const surprise = noEstimate ? null : event.eps_surprise_pct;
  // A surprise over 500% (an estimate near zero) is not a meaningful percentage.
  const number = surprise !== null && Math.abs(surprise) <= 5 && outcome !== "inline" ? formatSurpriseHeadline(surprise).replace(/^[+−-]/, "") : null;
  const revenue = revenueOutcome(event.revenue_actual, event.revenue_estimate);
  const rev = revenue ? revenueWords(revenue) : null;
  const move = reaction ? reactionWords(reaction) : null;
  const name = shortCompany(event.company_name, event.ticker);
  const eps = noEstimate ? `EPS ${formatEps(event.eps_actual)}, no estimate` : `EPS ${formatEps(event.eps_actual)} vs ${formatEps(event.eps_estimate)} estimate`;
  const revenueOnly = !rev && event.revenue_actual !== null ? `Revenue ${formatCompactCurrency(event.revenue_actual)}` : null;
  const facts = [
    eps,
    rev ? `${rev.lead}${rev.amount ? ` ${rev.amount}` : ""}` : revenueOnly,
    move ? `${move.verb}${move.amount ? ` ${move.amount}` : ""} ${move.when}` : null,
  ].filter(Boolean).join(" · ");
  const label =
    `${event.ticker}, ${name}, reported ${hourWords(event.hour)}. ` +
    (noEstimate ? `${eps}.` : `${number ? `${tone.by} ${number}` : tone.word}: ${eps}.`) +
    (rev ? ` ${rev.lead}${rev.amount ? ` ${rev.amount}` : ""}.` : revenueOnly ? ` ${revenueOnly}.` : "") +
    (move ? ` ${move.verb}${move.amount ? ` ${move.amount}` : ""} ${move.when}, from stored closes.` : "");
  return (
    <StockRow
      ticker={event.ticker}
      name={event.company_name}
      logoUrl={event.logo_url}
      subtitle={[name, when].filter(Boolean).join(" · ")}
      meta={facts}
      metaLines={2}
      right={
        <>
          <AppText variant="figure" color={noEstimate ? colors.textSecondary : tone.color} numberOfLines={1} tabular>
            {number ?? (noEstimate ? "Reported" : tone.word)}
          </AppText>
          {number || outcome === "inline" ? <AppText variant="micro" numberOfLines={1}>{tone.under}</AppText> : null}
        </>
      }
      onPress={onPress}
      accessibilityLabel={label}
      testID={`earnings-result-${event.ticker}`}
    />
  );
});
