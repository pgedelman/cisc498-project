import { type InitialState, NavigationContainer } from "@react-navigation/native";
import * as Notifications from "expo-notifications";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { launchFlight } from "../components/HeroFlight";
import { LoadingView } from "../components/StateViews";
import { pushedHero } from "../lib/heroFlight";
import { useAuthStore } from "../store/authStore";
import { navigationTheme } from "../theme";
import { AppStack } from "./AppStack";
import { navigationRef } from "./navigationRef";

const linking = {
  prefixes: ["insiderpulse://"],
  config: {
    screens: {
      CompanyDetail: "company/:companyId",
      FilingReport: "filing/:reportId",
      InsiderProfile: "insider/:cik?",
      CongressMember: "congress/member/:memberId",
      Fund: "funds/:fundId",
      Settings: "settings",
      Inbox: "inbox",
      Stake: "stakes/:stakeId",
      MainTabs: {
        screens: { Home: "home", Insiders: "insiders/:view?", Filings: "filings", Earnings: "earnings", Watchlist: "watchlist" },
      },
      Welcome: "welcome",
      Login: "login",
      Register: "register",
    },
  },
};

let lastState: InitialState | undefined;

type AlertData = { type?: string; companyId?: string; ticker?: string; reportId?: string; accessionNumber?: string };

/** Opens the report (filing alerts) or the company, with the trade or earnings section highlighted, when a notification is tapped. */
function useNotificationNavigation(enabled: boolean, navigationReady: boolean) {
  const handled = useRef(new Set<string>());

  useEffect(() => {
    if (Platform.OS === "web" || !enabled || !navigationReady) return;

    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const id = response.notification.request.identifier;
      if (handled.current.has(id)) return;
      handled.current.add(id);
      const data = response.notification.request.content.data as AlertData;
      if (!navigationRef.isReady()) return;
      if (data?.type === "filing_report" && data.reportId) {
        navigationRef.navigate("FilingReport", { reportId: data.reportId, ticker: data.ticker });
      } else if (data?.companyId) {
        const earnings = data.type === "earnings_tomorrow" || data.type === "earnings_result";
        navigationRef.navigate("CompanyDetail", {
          companyId: data.companyId,
          ticker: data.ticker,
          highlightAccession: earnings ? undefined : data.accessionNumber,
          highlight: earnings ? "earnings" : undefined,
        });
      }
    };

    Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, [enabled, navigationReady]);
}

/** Forget which screen was open, so the next mount starts on Today (used after a screen fails to draw). */
export function forgetNavigationState() {
  lastState = undefined;
}

export function RootNavigator() {
  const initialized = useAuthStore((s) => s.initialized);
  const session = useAuthStore((s) => s.session);
  const [ready, setReady] = useState(false);
  useNotificationNavigation(!!session, ready);

  if (!initialized) return <LoadingView label="Restoring your session…" />;

  return (
    <NavigationContainer ref={navigationRef} 
      theme={navigationTheme()}
      linking={linking}
      // The tree remounts when the palette changes; this puts the person back where they were.
      initialState={lastState}
      onStateChange={(state) => {
        // A company, member or fund page was just pushed: its logo or portrait travels there from the row that was tapped.
        const hero = pushedHero(lastState as never, state as never);
        if (hero) launchFlight(hero);
        lastState = state as InitialState | undefined;
      }}
      onReady={() => {
        // The state the app opened with is not announced as a change; it is what the first push is compared with.
        lastState ??= navigationRef.getRootState() as InitialState | undefined;
        setReady(true);
      }}
    >
      <AppStack />
    </NavigationContainer>
  );
}
