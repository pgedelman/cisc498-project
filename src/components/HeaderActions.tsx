import { useNavigation } from "@react-navigation/native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAuthStore } from "../store/authStore";
import { TickerSearchModal } from "./TickerSearchModal";
import { Touchable } from "./Touchable";
import { IconButton, UserAvatar } from "./ui";
import { themed } from "../theme";

/** Search and the account disc, at the top right of every tab. */
export function HeaderActions() {
  const navigation = useNavigation();
  const email = useAuthStore((s) => s.user?.email);
  const [searchOpen, setSearchOpen] = useState(false);
  return (
    <View style={styles.row}>
      <IconButton icon="search" label="Search stocks" onPress={() => setSearchOpen(true)} testID="header-search" />
      <Touchable
        onPress={() => navigation.navigate("Settings")}
        scale={0.9}
        haptic="tick"
        style={styles.account}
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
      />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  account: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
}));
