import { type RouteProp, useRoute } from "@react-navigation/native";
import { prefetchLeaderboard } from "../lib/prefetch";
import { queryClient } from "../lib/queryClient";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { SegmentedControl } from "../components/SegmentedControl";
import type { MainTabParamList } from "../navigation/types";
import { gutter, spacing, themed } from "../theme";
import { CongressScreen } from "./CongressScreen";
import { FeedScreen } from "./FeedScreen";
import { FundsScreen } from "./FundsScreen";
import { SignalsScreen } from "./SignalsScreen";
import { StakesScreen } from "./StakesScreen";

type InsidersView = "feed" | "leaders" | "congress" | "funds" | "stakes";
const VIEWS: InsidersView[] = ["feed", "leaders", "congress", "funds", "stakes"];

/**
 * Form 4 insider trades: the live feed, or companies ranked by the dollars
 * insiders bought or sold. A third view lists the stock trades members of
 * Congress report, and a fourth the holdings large investment firms report
 * on Form 13F; a fifth the 5% stakes filed on Schedule 13D and 13G. A link may
 * name the view to open (insiderpulse://insiders/congress, .../funds, .../stakes).
 */
export function InsidersScreen() {
  const asked = useRoute<RouteProp<MainTabParamList, "Insiders">>().params?.view;
  const [view, setView] = useState<InsidersView>(asked && VIEWS.includes(asked) ? asked : "feed");
  useEffect(() => {
    if (asked && VIEWS.includes(asked)) setView(asked);
  }, [asked]);
  // The Leaderboard is the view most often opened next: its first read starts once Live trades has drawn.
  useEffect(() => {
    const t = setTimeout(() => void prefetchLeaderboard(queryClient), 1500);
    return () => clearTimeout(t);
  }, []);
  const segment = (
    <View style={styles.segment}>
      <SegmentedControl
        variant="tabs"
        options={[
          { value: "feed", label: "Trades", accessibilityLabel: "Live trades" },
          { value: "leaders", label: "Top", accessibilityLabel: "Leaderboard" },
          { value: "congress", label: "Congress" },
          { value: "funds", label: "Funds" },
          { value: "stakes", label: "Stakes" },
        ]}
        value={view}
        onChange={setView}
        inset={gutter}
      />
    </View>
  );
  if (view === "congress") return <CongressScreen segment={segment} />;
  if (view === "funds") return <FundsScreen segment={segment} />;
  if (view === "stakes") return <StakesScreen segment={segment} />;
  return view === "feed" ? <FeedScreen segment={segment} /> : <SignalsScreen segment={segment} />;
}

const styles = themed(() => StyleSheet.create({
  // The tabs scroll sideways when they do not fit (a small phone, large text): their own inset keeps the gutter.
  segment: { marginTop: spacing.xs, marginBottom: spacing.md },
}));
