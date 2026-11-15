import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useCompanyFunds, useOpenFund } from "../hooks/useFunds";
import { asOfShort, changeSpoken, changeTag, type CompanyHolder, companyHolders, companyHoldersLine, formatWeight, longDay, quarterLabel, sharesLabel } from "../lib/funds";
import { formatCompactCurrency } from "../lib/format";
import { spelledAmount } from "../lib/headline";
import { avatarGap, avatarSize, colors, fonts, gutter, sectionGap, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { FundLogo } from "./FundLogo";
import { RowPressable, Touchable } from "./Touchable";
import { RowDivider, SectionHeader } from "./ui";

/** Funds shown before "Show all". */
const SHOWN = 5;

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
      <FundLogo name={holder.fund.name} logoUrl={holder.fund.logo_url} size={avatarSize} />
      <View style={styles.body}>
        <AppText variant="bodyStrong" numberOfLines={2}>{holder.fund.name}</AppText>
        <AppText variant="caption" numberOfLines={1}>{h ? `${formatWeight(h.weight)} of its portfolio` : "Held a quarter earlier"}</AppText>
        <AppText variant="mono" tabular numberOfLines={1} style={styles.dates}>{dates}</AppText>
      </View>
      <View style={styles.right}>
        <AppText variant="figure" tabular numberOfLines={1} color={h ? colors.text : colors.textSecondary}>{formatCompactCurrency(value)}</AppText>
        {tag ? <AppText tabular numberOfLines={1} style={[styles.tag, { color: toneColor(tag.tone) }]}>{tag.text}</AppText> : null}
      </View>
    </RowPressable>
  );
}

/**
 * A company page's section on the funds the app follows: which of them held
 * the stock at their latest 13F, how large it is in each portfolio, and what
 * each did in that quarter; a fund that sold out in its latest quarter is
 * listed last. Each row opens the fund. It draws nothing until it has
 * loaded, when it failed, when no followed fund holds or just sold the
 * stock, and while the backend has no fund holdings: the page is complete
 * without it.
 */
export function CompanyFundsSection({ companyId, now }: { companyId: string; now: number }) {
  const rows = useCompanyFunds(companyId);
  const openFund = useOpenFund();
  const [all, setAll] = useState(false);
  const holders = useMemo(() => companyHolders(rows.data ?? []), [rows.data]);
  if (!rows.data || rows.notSwitchedOn || holders.length === 0) return null;

  const shown = all ? holders : holders.slice(0, SHOWN);
  const newest = holders.map((h) => h.period).sort().pop() as string;
  const mixed = holders.some((h) => h.period !== newest);
  return (
    <View style={styles.section} testID="company-funds">
      <SectionHeader title="Held by funds" right={<AppText variant="eyebrow">{`13F · ${quarterLabel(newest)}`}</AppText>} />
      <AppText variant="caption" color={colors.textSecondary} style={[styles.padded, styles.line]}>{companyHoldersLine(holders)}</AppText>
      {shown.map((holder, i) => (
        <View key={holder.fund.id}>
          {i > 0 ? <RowDivider /> : null}
          <HolderRow holder={holder} now={now} onPress={() => openFund(holder.fund.id)} />
        </View>
      ))}
      {holders.length > SHOWN && !all ? (
        <Touchable onPress={() => setAll(true)} haptic="tick" scale={0.98} style={styles.showAll} accessibilityRole="button" accessibilityLabel={`Show all ${holders.length} funds`}>
          <AppText style={styles.showAllText}>{`Show all ${holders.length} funds`}</AppText>
          <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
        </Touchable>
      ) : null}
      <AppText variant="micro" style={[styles.padded, styles.note]}>
        {`From Form 13F reports: each fund's position on the last day of the quarter it last reported${mixed ? "" : ` (${longDay(newest)})`}, filed up to 45 days later. Not what they hold today.`}
      </AppText>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  section: { paddingTop: sectionGap },
  padded: { paddingHorizontal: gutter },
  line: { marginBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter, paddingVertical: 13, minHeight: 72, backgroundColor: colors.background },
  body: { flex: 1, minWidth: 0, gap: 2 },
  dates: { textTransform: "uppercase" },
  right: { alignItems: "flex-end", gap: 3 },
  tag: { ...fonts.monoMedium, fontSize: 12, lineHeight: 16, letterSpacing: 0.3 },
  showAll: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter, minHeight: 44, paddingRight: spacing.md },
  showAllText: { ...fonts.medium, fontSize: 14, color: colors.textSecondary },
  note: { marginTop: spacing.sm, lineHeight: 18 },
}));
