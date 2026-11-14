import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useCompanyCongress, useOpenMember } from "../hooks/useCongress";
import { companyCongressLine } from "../lib/congress";
import { colors, fonts, gutter, sectionGap, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { CongressRow } from "./CongressRow";
import { Touchable } from "./Touchable";
import { Divider, SectionHeader } from "./ui";

/** Trades shown before "Show all". */
const SHOWN = 5;

/**
 * A company page's last section: the members of Congress who reported
 * trading this stock, newest trade first, each name opening the member's
 * page. It draws nothing until it has loaded, when it failed, and while the
 * backend has not been given Congress trades: the page is complete without it.
 */
export function CompanyCongressSection({ companyId, now }: { companyId: string; now: number }) {
  const trades = useCompanyCongress(companyId);
  const openMember = useOpenMember();
  const [all, setAll] = useState(false);
  if (!trades.data || trades.notSwitchedOn) return null;

  const rows = trades.data;
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <View style={styles.section} testID="company-congress">
      <SectionHeader title="Congress trades" right={<AppText variant="eyebrow">House members</AppText>} />
      {rows.length === 0 ? (
        <AppText variant="caption" style={styles.padded}>No member of the House has reported trading this stock in the app's records.</AppText>
      ) : (
        <>
          <AppText variant="caption" color={colors.textSecondary} style={[styles.padded, styles.line]}>{companyCongressLine(rows)}</AppText>
          {shown.map((trade, i) => (
            <View key={trade.id}>
              {i > 0 ? <Divider style={styles.rule} /> : null}
              <CongressRow trade={trade} now={now} variant="company" onPress={() => openMember(trade.member_id)} onOpenMember={() => openMember(trade.member_id)} />
            </View>
          ))}
          {rows.length > SHOWN && !all ? (
            <Touchable onPress={() => setAll(true)} haptic="tick" scale={0.98} style={styles.showAll} accessibilityRole="button" accessibilityLabel={`Show all ${rows.length} trades`}>
              <AppText style={styles.showAllText}>{`Show all ${rows.length} trades`}</AppText>
              <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
            </Touchable>
          ) : null}
          <AppText variant="micro" style={[styles.padded, styles.note]}>
            Amounts are the ranges members must report, not exact figures.
          </AppText>
        </>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  section: { paddingTop: sectionGap },
  padded: { paddingHorizontal: gutter },
  line: { marginBottom: spacing.xs },
  rule: { marginHorizontal: gutter },
  showAll: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter, minHeight: 44, paddingRight: spacing.md },
  showAllText: { ...fonts.medium, fontSize: 14, color: colors.textSecondary },
  note: { marginTop: spacing.sm },
}));
