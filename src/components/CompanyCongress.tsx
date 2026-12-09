import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { useCompanyCongress, useOpenMember } from "../hooks/useCongress";
import { companyCongressLine } from "../lib/congress";
import { colors, gutter, sectionGap, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { CongressRow } from "./CongressRow";
import { SeeAll, useSeeAll } from "./SeeAll";
import { RowDivider, SectionHeader } from "./ui";

/**
 * A company's Congress trades (the full view behind its summary row): the
 * members of Congress who reported trading this stock, newest trade first,
 * eight at first and the rest in place, each name opening the member's page. It draws nothing until it has loaded, when it failed, and while the
 * backend has not been given Congress trades: the page is complete without it.
 */
/** Memoised: the page redraws on every frame a finger moves over its chart; this section does not. */
export const CompanyCongressSection = memo(function CompanyCongressSection({ companyId, now }: { companyId: string; now: number }) {
  const trades = useCompanyCongress(companyId);
  const openMember = useOpenMember();
  const rows = trades.data ?? [];
  const list = useSeeAll(rows);
  if (!trades.data || trades.notSwitchedOn) return null;

  return (
    <View style={styles.section} testID="company-congress">
      <SectionHeader title="Congress trades" right={<AppText variant="tag">House members</AppText>} />
      {rows.length === 0 ? (
        <AppText variant="caption" style={styles.padded}>No member of the House has reported trading this stock in the app's records.</AppText>
      ) : (
        <>
          <AppText variant="caption" color={colors.textSecondary} style={[styles.padded, styles.line]}>{companyCongressLine(rows)}</AppText>
          {list.rows.map((trade, i) => (
            <View key={trade.id}>
              {i > 0 ? <RowDivider /> : null}
              <CongressRow trade={trade} now={now} variant="company" onPress={() => openMember(trade.member_id)} onOpenMember={() => openMember(trade.member_id)} />
            </View>
          ))}
          {list.more ? <SeeAll count={rows.length} label="trades" onPress={list.open} /> : null}
          <AppText variant="micro" style={[styles.padded, styles.note]}>
            Amounts are the ranges members must report, not exact figures.
          </AppText>
        </>
      )}
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  section: { paddingTop: sectionGap },
  padded: { paddingHorizontal: gutter },
  line: { marginBottom: spacing.xs },
  note: { marginTop: spacing.sm },
}));
