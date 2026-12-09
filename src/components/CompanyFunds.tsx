import { useMemo, memo } from "react";
import { StyleSheet, View } from "react-native";
import { useCompanyFunds, useOpenFund } from "../hooks/useFunds";
import { asOfShort, changeSpoken, changeTag, type CompanyHolder, companyHolders, companyHoldersLine, formatWeight, longDay, quarterLabel, sharesLabel } from "../lib/funds";
import { formatCompactCurrency } from "../lib/format";
import { spelledAmount } from "../lib/headline";
import { avatarGap, avatarSize, colors, fonts, gutter, sectionGap, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { FundLogo } from "./FundLogo";
import { SeeAll, useSeeAll } from "./SeeAll";
import { RowPressable } from "./Touchable";
import { RowDivider, SectionHeader } from "./ui";
import { HeroSourceMark, heroKey } from "./HeroFlight";

const toneColor = (tone: "buy" | "sell" | "neutral") => (tone === "buy" ? colors.buy : tone === "sell" ? colors.sell : colors.textSecondary);

/** One fund's position in this company: its logo and name, the weight in its portfolio, and what it did in its latest quarter. */
function HolderRow({ holder, now, onPress }: { holder: CompanyHolder; now: number; onPress: () => void }) {
  const h = holder.holding;
  const tag = changeTag(holder.kind ? { kind: holder.kind, sharesChange: holder.sharesChange } : null);
  const value = h ? h.value : holder.previous?.value ?? 0;
  const dates = asOfShort(holder.period, holder.fund.latest_filed, now);
  return (
    <RowPressable
      onPress={onPress}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={[
        holder.fund.name,
        h ? `${formatWeight(h.weight)} of its reported portfolio, ${spelledAmount(h.value)}, ${sharesLabel(h.shares, h.share_type)}` : `sold its whole position, which was ${spelledAmount(value)} a quarter earlier`,
        holder.kind && h ? changeSpoken({ kind: holder.kind, sharesChange: holder.sharesChange }) : null,
        dates,
      ].filter(Boolean).join(", ")}
      accessibilityHint="Opens the fund's holdings"
      testID={`company-fund-${holder.fund.slug}`}
    >
      <HeroSourceMark heroKey={heroKey("fund", holder.fund.id)} size={avatarSize} draw={(size) => <FundLogo name={holder.fund.name} logoUrl={holder.fund.logo_url} size={size} />} />
      <View style={styles.body}>
        <AppText variant="bodyStrong" numberOfLines={2}>{holder.fund.name}</AppText>
        <AppText variant="caption" numberOfLines={1}>{h ? `${formatWeight(h.weight)} of its portfolio` : "Held a quarter earlier"}</AppText>
        <AppText variant="micro" numberOfLines={1} style={styles.dates}>{dates}</AppText>
      </View>
      <View style={styles.right}>
        <AppText variant="figure" tabular numberOfLines={1} color={h ? colors.text : colors.textSecondary}>{formatCompactCurrency(value)}</AppText>
        {tag ? <AppText tabular numberOfLines={1} style={[styles.tag, { color: toneColor(tag.tone) }]}>{tag.text}</AppText> : null}
      </View>
    </RowPressable>
  );
}

/**
 * A company's Held by funds (its own page, behind the company's summary row):
 * which of the funds the app follows held
 * the stock at their latest 13F, how large it is in each portfolio, and what
 * each did in that quarter; a fund that sold out in its latest quarter is
 * listed last. Each row opens the fund. It draws nothing until it has
 * loaded, when it failed, when no followed fund holds or just sold the
 * stock, and while the backend has no fund holdings: the page is complete
 * without it.
 */
/** Memoised: the page redraws on every frame a finger moves over its chart; this section does not. */
export const CompanyFundsSection = memo(function CompanyFundsSection({ companyId, now }: { companyId: string; now: number }) {
  const rows = useCompanyFunds(companyId);
  const openFund = useOpenFund();
  const holders = useMemo(() => companyHolders(rows.data ?? []), [rows.data]);
  const list = useSeeAll(holders);
  if (!rows.data || rows.notSwitchedOn || holders.length === 0) return null;

  const newest = holders.map((h) => h.period).sort().pop() as string;
  const mixed = holders.some((h) => h.period !== newest);
  return (
    <View style={styles.section} testID="company-funds">
      <SectionHeader title="Held by funds" right={<AppText variant="tag">{`13F · ${quarterLabel(newest)}`}</AppText>} />
      <AppText variant="caption" color={colors.textSecondary} style={[styles.padded, styles.line]}>{companyHoldersLine(holders)}</AppText>
      {list.rows.map((holder, i) => (
        <View key={holder.fund.id}>
          {i > 0 ? <RowDivider /> : null}
          <HolderRow holder={holder} now={now} onPress={() => openFund(holder.fund.id)} />
        </View>
      ))}
      {list.more ? <SeeAll count={holders.length} label="funds" onPress={list.open} /> : null}
      <AppText variant="micro" style={[styles.padded, styles.note]}>
        {`From Form 13F reports: each fund's position on the last day of the quarter it last reported${mixed ? "" : ` (${longDay(newest)})`}, filed up to 45 days later. Not what they hold today.`}
      </AppText>
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  section: { paddingTop: sectionGap },
  padded: { paddingHorizontal: gutter },
  line: { marginBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter, paddingVertical: 13, minHeight: 72, backgroundColor: colors.background },
  body: { flex: 1, minWidth: 0, gap: 2 },
  dates: {},
  right: { alignItems: "flex-end", gap: 3 },
  tag: { ...fonts.monoMedium, fontSize: 12, lineHeight: 16, letterSpacing: 0.3 },
  note: { marginTop: spacing.sm, lineHeight: 18 },
}));
