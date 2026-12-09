import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { asOfShort, type Fund, headlineLine, quarterLabel, shortDay, type TopHolding } from "../lib/funds";
import { formatCompactCurrency } from "../lib/format";
import { shortCompany } from "../lib/headline";
import { avatarSize, colors, themed } from "../theme";
import { AppText, MetaLine } from "./AppText";
import { FundLogo } from "./FundLogo";
import { RowPressable } from "./Touchable";
import { RankBar } from "./RankBar";
import { feedRow, RowLines, TickerAvatar } from "./ui";
import { HeroSourceMark, heroKey } from "./HeroFlight";

/** The size of each of the three logos that preview a fund's largest positions. */
const TOP_LOGO = 22;

/** The three largest positions as small overlapping logos (letters for a holding with no company in the app). */
export function TopHoldingLogos({ holdings }: { holdings: TopHolding[] }) {
  if (holdings.length === 0) return null;
  return (
    <View style={styles.tops} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {holdings.slice(0, 3).map((h, i) => (
        <View key={h.cusip} style={[styles.disc, i > 0 && styles.discNext]}>
          <TickerAvatar ticker={h.ticker ?? h.name} logoUrl={h.logo_url} size={TOP_LOGO} />
        </View>
      ))}
    </View>
  );
}

const topName = (h: TopHolding) => h.ticker ?? shortCompany(h.name);


/** "top three 51%": how much of the reported value the three largest positions are, or null. */
export function topShare(tops: TopHolding[]): { count: number; share: number } | null {
  const weighed = tops.slice(0, 3).filter((h) => h.weight !== null && h.weight > 0);
  if (weighed.length === 0) return null;
  return { count: weighed.length, share: weighed.reduce((sum, h) => sum + (h.weight ?? 0), 0) };
}

/** The quarter a group of funds reports, and the day most of them filed it. */
export interface FundGroupDates {
  period: string | null;
  filed: string | null;
}

/** A list of funds under quarter headers: a header, then its funds. */
export type FundListItem =
  | { type: "header"; id: string; text: string; dates: FundGroupDates }
  | { type: "fund"; id: string; fund: Fund; dates: FundGroupDates };

/** The most common of some days (the newest on a tie), or null. */
function mostCommon(days: (string | null)[]): string | null {
  const counts = new Map<string, number>();
  for (const d of days) if (d) counts.set(d, (counts.get(d) ?? 0) + 1);
  let best: string | null = null;
  for (const [d, n] of counts) if (!best || n > counts.get(best)! || (n === counts.get(best) && d > best)) best = d;
  return best;
}

/**
 * The Funds list under quarter headers, newest quarter first, each fund in
 * the order given (`sortFunds`). A header says the quarter, the day its
 * holdings are from and the day most of its funds filed ("Q3 2026 · as of
 * Sep 30 · filed Nov 14"), so the rows under it say a date only when theirs
 * differs. While funds are still filing the newest quarter, its header also
 * says how many have.
 */
export function fundGroups(funds: Fund[], now: number = Date.now()): FundListItem[] {
  const periods = [...new Set(funds.map((f) => f.latest_period))].sort((a, b) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? 1 : -1));
  const newest = periods[0] ?? null;
  const out: FundListItem[] = [];
  for (const period of periods) {
    const members = funds.filter((f) => f.latest_period === period);
    const dates = { period, filed: mostCommon(members.map((f) => f.latest_filed)) };
    const asOf = asOfShort(period, dates.filed, now);
    const progress = period && period === newest && members.length < funds.length ? ` · ${members.length} of ${funds.length} have filed` : "";
    const text = period ? `${quarterLabel(period)} · ${asOf.charAt(0).toLowerCase()}${asOf.slice(1)}${progress}` : asOf;
    out.push({ type: "header", id: `quarter-${period ?? "none"}`, text, dates });
    for (const fund of members) out.push({ type: "fund", id: fund.id, fund, dates });
  }
  return out;
}

/**
 * One fund in the list, in two lines: its name with the reported value at the
 * right, then who runs it and how many positions. The largest positions and
 * the quarter's new and sold positions are on the fund's page, a tap away.
 * Under a quarter header (`group`) the row says a date only when its own
 * differs from the header's; on its own it says the day the holdings are
 * from and the day they were filed.
 *
 * In a list ranked by size (`max`: the largest fund's reported value, the
 * same for every row) the rule along the row's foot is drawn heavier for as
 * far as this fund's value reaches against it (`RankBar`), so the list reads
 * as a bar chart. A list in another order passes no `max` and draws no bar:
 * a length would mean nothing against its neighbours.
 */
export const FundRow = memo(function FundRow({
  fund,
  now,
  onPress,
  group,
  max,
  arrive = false,
  delay = 0,
}: {
  fund: Fund;
  now: number;
  onPress?: () => void;
  /** The quarter header the row sits under. */
  group?: FundGroupDates;
  /** The largest reported value in a list ranked by size: draws the row's bar against it. */
  max?: number | null;
  /** The row is part of the screen's first showing: its bar grows in with it. Otherwise it is simply drawn. */
  arrive?: boolean;
  /** Milliseconds before the bar starts, to follow the row's own rise. */
  delay?: number;
}) {
  const tops = fund.top_holdings ?? [];
  const top = topShare(tops);
  const positions = fund.positions !== null ? `${fund.positions} position${fund.positions === 1 ? "" : "s"}` : null;
  const moves = headlineLine(fund.headline);
  const dates = asOfShort(fund.latest_period, fund.latest_filed, now);
  const thisYear = `${new Date(now).getFullYear()}-01-01`;
  // Under a header, only what differs from it.
  const own = !group || group.period !== fund.latest_period ? dates : fund.latest_filed && fund.latest_filed !== group.filed ? `filed ${shortDay(fund.latest_filed, thisYear)}` : null;
  const value = fund.total_value !== null ? formatCompactCurrency(fund.total_value) : "—";
  return (
    <RowPressable
      onPress={onPress}
      disabled={!onPress}
      style={feedRow.row}
      accessibilityRole={onPress ? "button" : "summary"}
      accessibilityLabel={[
        fund.name,
        fund.manager ? `run by ${fund.manager}` : null,
        fund.total_value !== null ? `reported ${value} in ${fund.positions ?? 0} positions` : "no holdings report on record",
        tops.length ? `largest: ${tops.map(topName).join(", ")}${top ? `, ${Math.round(top.share * 100)}% of it together` : ""}` : null,
        moves,
        dates,
      ].filter(Boolean).join(", ")}
      accessibilityHint="Opens the fund's holdings"
      testID={`fund-row-${fund.slug}`}
    >
      <HeroSourceMark heroKey={heroKey("fund", fund.id)} size={avatarSize} draw={(size) => <FundLogo name={fund.name} logoUrl={fund.logo_url} size={size} />} />
      <RowLines
        title={fund.name}
        amount={<AppText variant="figure" tabular numberOfLines={1}>{value}</AppText>}
        meta={fund.manager || positions || own ? <MetaLine parts={[fund.manager, positions, own]} /> : null}
      />
      {max ? <RankBar value={fund.total_value} max={max} arrive={arrive} delay={delay} testID="fund-bar" /> : null}
    </RowPressable>
  );
});

const styles = themed(() => StyleSheet.create({
  tops: { flexDirection: "row", alignItems: "center" },
  // Each logo sits on a ring of the page colour, so the overlap reads as three discs.
  disc: { borderRadius: (TOP_LOGO + 4) / 2, borderWidth: 2, borderColor: colors.background },
  discNext: { marginLeft: -8 },
}));
