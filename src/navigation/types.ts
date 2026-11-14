import type { NavigatorScreenParams } from "@react-navigation/native";

export type AuthStackParamList = {
  Welcome: undefined;
  Login: undefined;
  Register: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Insiders: undefined;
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
  Settings: undefined;
  Alerts: undefined;
};

export type RootParamList = AuthStackParamList & AppStackParamList;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends AuthStackParamList, AppStackParamList {}
  }
}
