import { useMemo, memo } from "react";
import { StyleSheet, View } from "react-native";
import { useCompanyStakes, useOpenStake } from "../hooks/useStakes";
import { dayOf, dayWord } from "../lib/dates";
import { sentenceCase } from "../lib/format";
import { currentHolders, filerName, scheduleLabel, type Stake, stakePercent } from "../lib/stakes";
import { avatarGap, avatarSize, colors, gutter, sectionGap, spacing, themed } from "../theme";
import { AppText, MetaLine } from "./AppText";
import { FundLogo } from "./FundLogo";
import { SeeAll, useSeeAll } from "./SeeAll";
import { RowPressable } from "./Touchable";
import { RowDivider, SectionHeader } from "./ui";

/** One holder: the filer, activist or passive and when they last filed, and their stake. */
function HolderRow({ stake, today, onPress }: { stake: Stake; today: string; onPress: () => void }) {
  const who = filerName(stake.filer_name);
  const pct = stakePercent(stake.percent_of_class);
  const filed = dayWord(stake.filed_date, today);
  return (
    <RowPressable
      onPress={onPress}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={`${who}, ${pct ? `${pct} of the shares` : "a stake of 5% or more"}, ${stake.schedule === "13D" ? "activist, Schedule 13D" : "passive, Schedule 13G"}, last filed ${filed}`}
      accessibilityHint="Opens the filing"
      testID={`company-stake-${stake.accession_number}`}
    >
      <FundLogo name={who} size={avatarSize} />
      <View style={styles.body}>
        <AppText variant="bodyStrong" numberOfLines={2}>{who}</AppText>
        <MetaLine parts={[{ text: sentenceCase(scheduleLabel(stake.schedule)), color: stake.schedule === "13D" ? colors.accent : undefined }, `filed ${filed}`]} />
      </View>
      <AppText variant="figure" tabular>{pct ?? "5%+"}</AppText>
    </RowPressable>
  );
}

/**
 * A company's "5% holders" (its own page, behind the summary row): each filer's latest Schedule 13D or 13G
 * about the company, largest stake first, leaving out those whose latest
 * filing says they fell below 5%. Draws nothing until it has loaded, when it
 * failed, when nobody has filed, and while the backend has no stakes.
 */
/** Memoised: the page redraws on every frame a finger moves over its chart; this section does not. */
export const CompanyStakesSection = memo(function CompanyStakesSection({ companyId, now }: { companyId: string; now: number }) {
  const rows = useCompanyStakes(companyId);
  const openStake = useOpenStake();
  const holders = useMemo(() => currentHolders(rows.data ?? []), [rows.data]);
  const list = useSeeAll(holders);
  if (!rows.data || rows.notSwitchedOn || holders.length === 0) return null;
  const today = dayOf(now);
  const activists = holders.filter((h) => h.schedule === "13D").length;
  return (
    <View style={styles.section} testID="company-stakes">
      <SectionHeader title="5% holders" right={<AppText variant="tag">13D · 13G</AppText>} />
      <AppText variant="caption" color={colors.textSecondary} style={[styles.padded, styles.line]}>
        {`${holders.length === 1 ? "One holder has" : `${holders.length} holders have`} filed a stake of 5% or more${activists ? `, ${activists === holders.length ? (activists === 1 ? "as an activist" : "all as activists") : `${activists} as ${activists === 1 ? "an activist" : "activists"}`}` : ""}.`}
      </AppText>
      {list.rows.map((h, i) => (
        <View key={h.id}>
          {i > 0 ? <RowDivider /> : null}
          <HolderRow stake={h} today={today} onPress={() => openStake(h.id)} />
        </View>
      ))}
      {list.more ? <SeeAll count={holders.length} label="holders" onPress={list.open} /> : null}
      <AppText variant="micro" style={[styles.padded, styles.note]}>
        Each holder's latest Schedule 13D or 13G about the company, as filed with the SEC. A stake is reported on the day of its event; holdings move after it.
      </AppText>
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  section: { paddingTop: sectionGap },
  padded: { paddingHorizontal: gutter },
  line: { marginBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter, paddingVertical: 13, minHeight: 72, backgroundColor: colors.background },
  body: { flex: 1, minWidth: 0, gap: 3 },
  meta: {},
  note: { marginTop: spacing.sm, lineHeight: 18 },
}));
