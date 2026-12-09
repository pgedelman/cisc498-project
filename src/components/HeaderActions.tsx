import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { memo, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useInboxUnread } from "../hooks/useInbox";
import { HEADER, NARROW } from "../lib/chrome";
import { badgeText } from "../lib/inbox";
import { useAuthStore } from "../store/authStore";
import { TickerSearchModal } from "./TickerSearchModal";
import { Touchable } from "./Touchable";
import { AppText } from "./AppText";
import { IconButton, UserAvatar } from "./ui";
import { colors, fonts, themed, typeScale } from "../theme";

/** The inbox, with how many events are new since it was last opened. */
const InboxBell = memo(function InboxBell({ onPress }: { onPress: () => void }) {
  const unread = useInboxUnread();
  const badge = badgeText(unread);
  return (
    <Touchable
      onPress={onPress}
      scale={0.9}
      haptic="tick"
      style={styles.bell}
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Inbox, ${unread} new` : "Inbox"}
      testID="header-inbox"
    >
      <Ionicons name={unread > 0 ? "notifications" : "notifications-outline"} size={23} color={colors.text} />
      {badge ? (
        <View style={styles.badge} pointerEvents="none" testID="header-inbox-badge">
          <AppText style={styles.badgeText} maxFontSizeMultiplier={1}>{badge}</AppText>
        </View>
      ) : null}
    </Touchable>
  );
});

/**
 * Search, the inbox and the account disc, at the right end of every tab's header line. Memoised: it
 * takes nothing from the tab, whose list redraws its header each time a page or a row's chart arrives.
 * Each is a 44pt target; on a small phone they are drawn 6pt closer together (the targets overlap a
 * little, each still 44) so the title beside them is never squeezed.
 */
export const HeaderActions = memo(function HeaderActions() {
  const navigation = useNavigation();
  const email = useAuthStore((s) => s.user?.email);
  const [searchOpen, setSearchOpen] = useState(false);
  const closer = useWindowDimensions().width < NARROW ? styles.closer : null;
  return (
    <View style={styles.row}>
      <IconButton icon="search" label="Search stocks" onPress={() => setSearchOpen(true)} testID="header-search" />
      <View style={closer}>
        <InboxBell onPress={() => navigation.navigate("Inbox")} />
      </View>
      <Touchable
        onPress={() => navigation.navigate("Settings")}
        scale={0.9}
        haptic="tick"
        style={[styles.account, closer]}
        accessibilityRole="button"
        accessibilityLabel="Account and settings"
        testID="header-account"
      >
        <UserAvatar email={email} />
      </Touchable>
      <TickerSearchModal
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpen={(company) => {
          setSearchOpen(false);
          navigation.navigate("CompanyDetail", { companyId: company.id, ticker: company.ticker });
        }}
        onOpenMember={(member) => {
          setSearchOpen(false);
          navigation.navigate("CongressMember", { memberId: member.id });
        }}
        onOpenFund={(fund) => {
          setSearchOpen(false);
          navigation.navigate("Fund", { fundId: fund.id });
        }}
        onOpenStake={(stake) => {
          setSearchOpen(false);
          navigation.navigate("Stake", { stakeId: stake.id });
        }}
        onOpenInsider={(ref) => {
          setSearchOpen(false);
          navigation.navigate("InsiderProfile", ref.cik ? { cik: ref.cik, name: ref.name } : { name: ref.name });
        }}
      />
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  closer: { marginLeft: HEADER.actionNarrow - HEADER.action },
  account: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  bell: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  badge: {
    position: "absolute",
    top: 6,
    right: 4,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
  },
  badgeText: { ...fonts.monoMedium, fontSize: typeScale.axis.fontSize, lineHeight: 13, color: colors.background },
}));
