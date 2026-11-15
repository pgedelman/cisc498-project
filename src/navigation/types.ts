import type { NavigatorScreenParams } from "@react-navigation/native";

/** Signing in is optional: these open on top of the app when someone asks for an account. */
export type AuthStackParamList = {
  Welcome: undefined;
  Login: undefined;
  Register: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  /** `view` opens the tab on one of its views (deep links insiderpulse://insiders/congress, insiderpulse://insiders/funds). */
  Insiders: { view?: "feed" | "leaders" | "congress" | "funds" } | undefined;
  Filings: undefined;
  Earnings: undefined;
  Watchlist: undefined;
};

export type AppStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  CompanyDetail: {
    companyId: string;
    ticker?: string;
    /** From an insider-buy alert: the trade to highlight. */
    highlightAccession?: string;
    /** From an earnings alert: scroll to and highlight the earnings section. */
    highlight?: "earnings";
  };
  FilingReport: { reportId: string; ticker?: string };
  /** One insider: by SEC number (CIK), or by the exact filed name when a row has none. */
  InsiderProfile: { cik?: string; name?: string };
  /** One member of Congress: their reported trades and the original filings. */
  CongressMember: { memberId: string };
  /** One investment firm's 13F holdings: by id, or by the name in a link (insiderpulse://funds/berkshire-hathaway). */
  Fund: { fundId: string };
  Settings: undefined;
  Alerts: undefined;
} & AuthStackParamList;

export type RootParamList = AppStackParamList;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends AppStackParamList {}
  }
}
