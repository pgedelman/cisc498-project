import { type RouteProp, useRoute } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { SegmentedControl } from "../components/SegmentedControl";
import type { MainTabParamList } from "../navigation/types";
import { gutter, spacing, themed } from "../theme";
import { CongressScreen } from "./CongressScreen";
import { FeedScreen } from "./FeedScreen";
import { SignalsScreen } from "./SignalsScreen";

type InsidersView = "feed" | "leaders" | "congress";
const VIEWS: InsidersView[] = ["feed", "leaders", "congress"];

/**
 * Form 4 insider trades: the live feed, or companies ranked by the dollars
 * insiders bought or sold. A third view lists the stock trades members of
 * Congress report. A link may name the view to open (insiderpulse://insiders/congress).
 */
export function InsidersScreen() {
  const asked = useRoute<RouteProp<MainTabParamList, "Insiders">>().params?.view;
  const [view, setView] = useState<InsidersView>(asked && VIEWS.includes(asked) ? asked : "feed");
  useEffect(() => {
    if (asked && VIEWS.includes(asked)) setView(asked);
  }, [asked]);
  const segment = (
    <View style={styles.segment}>
      <SegmentedControl
        variant="tabs"
        options={[
          { value: "feed", label: "Live trades" },
          { value: "leaders", label: "Leaderboard" },
          { value: "congress", label: "Congress" },
        ]}
        value={view}
        onChange={setView}
      />
    </View>
  );
  if (view === "congress") return <CongressScreen segment={segment} />;
  return view === "feed" ? <FeedScreen segment={segment} /> : <SignalsScreen segment={segment} />;
}

const styles = themed(() => StyleSheet.create({
  segment: { paddingHorizontal: gutter, marginTop: spacing.xs, marginBottom: spacing.md },
}));
