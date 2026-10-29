import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { colors } from "../theme";
import { TickerSearchModal } from "./TickerSearchModal";

/** Search and account buttons shown at the top right of every tab. */
export function HeaderActions() {
  const navigation = useNavigation();
  const [searchOpen, setSearchOpen] = useState(false);
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => setSearchOpen(true)}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Search stocks"
        testID="header-search"
      >
        <Ionicons name="search" size={22} color={colors.text} />
      </Pressable>
      <Pressable
        onPress={() => navigation.navigate("Settings")}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Account and settings"
        testID="header-account"
      >
        <Ionicons name="person-circle-outline" size={25} color={colors.text} />
      </Pressable>
      <TickerSearchModal
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpen={(company) => {
          setSearchOpen(false);
          navigation.navigate("CompanyDetail", { companyId: company.id, ticker: company.ticker });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  // 44 pt touch targets.
  button: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.6 },
});
