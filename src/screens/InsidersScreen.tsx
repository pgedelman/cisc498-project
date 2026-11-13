import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { SegmentedControl } from "../components/SegmentedControl";
import { gutter, spacing, themed } from "../theme";
import { FeedScreen } from "./FeedScreen";
import { SignalsScreen } from "./SignalsScreen";

type InsidersView = "feed" | "leaders";

/** Form 4 insider trades: the live feed, or companies ranked by the dollars insiders bought or sold. */
export function InsidersScreen() {
  const [view, setView] = useState<InsidersView>("feed");
  const segment = (
    <View style={styles.segment}>
      <SegmentedControl
        variant="tabs"
        options={[
          { value: "feed", label: "Live trades" },
          { value: "leaders", label: "Leaderboard" },
        ]}
        value={view}
        onChange={setView}
      />
    </View>
  );
  return view === "feed" ? <FeedScreen segment={segment} /> : <SignalsScreen segment={segment} />;
}

const styles = themed(() => StyleSheet.create({
  segment: { paddingHorizontal: gutter, marginTop: spacing.xs, marginBottom: spacing.md },
}));
