import { useState } from "react";
import { SegmentedControl } from "../components/SegmentedControl";
import { FeedScreen } from "./FeedScreen";
import { SignalsScreen } from "./SignalsScreen";

type InsidersView = "feed" | "leaders";

/** Form 4 insider trades: the live feed, or companies ranked by the dollars insiders bought or sold. */
export function InsidersScreen() {
  const [view, setView] = useState<InsidersView>("feed");
  const segment = (
    <SegmentedControl
      options={[
        { value: "feed", label: "Live trades" },
        { value: "leaders", label: "Leaderboard" },
      ]}
      value={view}
      onChange={setView}
    />
  );
  return view === "feed" ? <FeedScreen segment={segment} /> : <SignalsScreen segment={segment} />;
}
