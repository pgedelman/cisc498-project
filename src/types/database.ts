/**
 * Supabase schema types (mirrors supabase/migrations). Regenerate with
 * `npx supabase gen types typescript --linked > src/types/database.ts`
 * after changing the database.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12.2";
  };
  public: {
    Tables: {
      companies: {
        Row: {
          id: string;
          ticker: string;
          cik: string;
          company_name: string;
          market_cap: number | null;
          created_at: string;
          last_synced_at: string | null;
          market_cap_updated_at: string | null;
          market_cap_checked_at: string | null;
          filings_checked_at: string | null;
          logo_url: string | null;
          industry: string | null;
          profile_checked_at: string | null;
          earnings_checked_at: string | null;
          indexes: string[];
          in_universe: boolean;
        };
        Insert: {
          id?: string;
          ticker: string;
          cik: string;
          company_name: string;
          market_cap?: number | null;
          created_at?: string;
          last_synced_at?: string | null;
          market_cap_updated_at?: string | null;
          market_cap_checked_at?: string | null;
          filings_checked_at?: string | null;
          logo_url?: string | null;
          industry?: string | null;
          profile_checked_at?: string | null;
          earnings_checked_at?: string | null;
          indexes?: string[];
        };
        Update: {
          id?: string;
          ticker?: string;
          cik?: string;
          company_name?: string;
          market_cap?: number | null;
          created_at?: string;
          last_synced_at?: string | null;
          market_cap_updated_at?: string | null;
          market_cap_checked_at?: string | null;
          filings_checked_at?: string | null;
          logo_url?: string | null;
          industry?: string | null;
          profile_checked_at?: string | null;
          earnings_checked_at?: string | null;
          indexes?: string[];
        };
        Relationships: [];
      };
      insider_transactions: {
        Row: {
          id: string;
          company_id: string;
          accession_number: string;
          filing_date: string;
          transaction_date: string;
          reporting_owner_name: string;
          owner_title: string | null;
          transaction_code: string;
          shares: number;
          price_per_share: number;
          total_value: number;
          is_direct: boolean | null;
          post_transaction_shares: number | null;
          created_at: string;
          insider_cik: string | null;
          is_10b5_1: boolean;
          is_sell_to_cover: boolean;
          /** Sale of shares just acquired by exercising options (exercise-and-sell). */
          is_option_sale: boolean;
          /** The filed price looks wrong (e.g. the total typed into the price field); never counts. */
          price_suspect: boolean;
          parser_version: number;
          /** +1 discretionary open-market buy, -1 discretionary open-market sale, 0 routine / other (generated). */
          signal_direction: number;
          /** Buys: % increase of the holding; sales: % of the holding sold (generated). */
          stake_change_pct: number | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          accession_number: string;
          filing_date: string;
          transaction_date: string;
          reporting_owner_name: string;
          owner_title?: string | null;
          transaction_code: string;
          shares: number;
          price_per_share: number;
          total_value?: never;
          is_direct?: boolean | null;
          post_transaction_shares?: number | null;
          created_at?: string;
          insider_cik?: string | null;
          is_10b5_1?: boolean;
          is_sell_to_cover?: boolean;
          is_option_sale?: boolean;
          price_suspect?: boolean;
          parser_version?: number;
          signal_direction?: never;
          stake_change_pct?: never;
        };
        Update: {
          id?: string;
          company_id?: string;
          accession_number?: string;
          filing_date?: string;
          transaction_date?: string;
          reporting_owner_name?: string;
          owner_title?: string | null;
          transaction_code?: string;
          shares?: number;
          price_per_share?: number;
          total_value?: never;
          is_direct?: boolean | null;
          post_transaction_shares?: number | null;
          created_at?: string;
          insider_cik?: string | null;
          is_10b5_1?: boolean;
          is_sell_to_cover?: boolean;
          is_option_sale?: boolean;
          price_suspect?: boolean;
          parser_version?: number;
          signal_direction?: never;
          stake_change_pct?: never;
        };
        Relationships: [
          {
            foreignKeyName: "insider_transactions_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      sentiment_scores: {
        Row: {
          id: string;
          company_id: string;
          wisi_score: number;
          last_updated: string;
          net_weighted_value: number;
          buy_count: number;
          sell_count: number;
          sentiment_index: number | null;
          sentiment_label: string | null;
          signal_score: number;
          signal_label: string;
          signal_buyers: number;
          signal_sellers: number;
          signal_buy_value: number;
          signal_sell_value: number;
          signal_cluster_points: number;
          signal_last_trade_date: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          wisi_score?: number;
          last_updated?: string;
          net_weighted_value?: number;
          buy_count?: number;
          sell_count?: number;
          sentiment_index?: never;
          sentiment_label?: never;
          signal_score?: number;
          signal_label?: string;
          signal_buyers?: number;
          signal_sellers?: number;
          signal_buy_value?: number;
          signal_sell_value?: number;
          signal_cluster_points?: number;
          signal_last_trade_date?: string | null;
        };
        Update: {
          id?: string;
          company_id?: string;
          wisi_score?: number;
          last_updated?: string;
          net_weighted_value?: number;
          buy_count?: number;
          sell_count?: number;
          sentiment_index?: never;
          sentiment_label?: never;
          signal_score?: number;
          signal_label?: string;
          signal_buyers?: number;
          signal_sellers?: number;
          signal_buy_value?: number;
          signal_sell_value?: number;
          signal_cluster_points?: number;
          signal_last_trade_date?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sentiment_scores_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      watchlists: {
        Row: {
          id: string;
          user_id: string;
          company_id: string;
          muted: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          company_id: string;
          muted?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          company_id?: string;
          muted?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "watchlists_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      alert_preferences: {
        Row: {
          user_id: string;
          watched_buys: boolean;
          earnings_tomorrow: boolean;
          earnings_results: boolean;
          cluster_buys: boolean;
          quiet_hours: boolean;
          quiet_start: number;
          quiet_end: number;
          timezone: string;
          daily_cap: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id?: string;
          watched_buys?: boolean;
          earnings_tomorrow?: boolean;
          earnings_results?: boolean;
          cluster_buys?: boolean;
          quiet_hours?: boolean;
          quiet_start?: number;
          quiet_end?: number;
          timezone?: string;
          daily_cap?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          watched_buys?: boolean;
          earnings_tomorrow?: boolean;
          earnings_results?: boolean;
          cluster_buys?: boolean;
          quiet_hours?: boolean;
          quiet_start?: number;
          quiet_end?: number;
          timezone?: string;
          daily_cap?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      alert_log: {
        Row: {
          id: number;
          user_id: string;
          company_id: string | null;
          kind: string;
          dedupe_key: string;
          title: string;
          body: string;
          data: Json;
          sent_at: string;
        };
        Insert: {
          id?: number;
          user_id: string;
          company_id?: string | null;
          kind: string;
          dedupe_key: string;
          title: string;
          body: string;
          data?: Json;
          sent_at?: string;
        };
        Update: {
          id?: number;
          user_id?: string;
          company_id?: string | null;
          kind?: string;
          dedupe_key?: string;
          title?: string;
          body?: string;
          data?: Json;
          sent_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          email: string | null;
          expo_push_token: string | null;
          push_platform: string | null;
          whale_alerts_enabled: boolean;
          report_alerts_enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          expo_push_token?: string | null;
          push_platform?: string | null;
          whale_alerts_enabled?: boolean;
          report_alerts_enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string | null;
          expo_push_token?: string | null;
          push_platform?: string | null;
          whale_alerts_enabled?: boolean;
          report_alerts_enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      filing_reports: {
        Row: {
          id: string;
          filing_id: string;
          company_id: string;
          prior_report_id: string | null;
          status: string;
          report_score: number | null;
          score_label: string | null;
          summary: string | null;
          outlook: string | null;
          new_risks: number;
          changed_risks: number;
          removed_risks: number;
          unchanged_risks: number;
          created_at: string;
        };
        // Written only by the analyze-filings Edge Function.
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      earnings_events: {
        Row: {
          company_id: string;
          fiscal_year: number;
          fiscal_quarter: number;
          report_date: string | null;
          hour: string | null;
          period_end: string | null;
          eps_estimate: number | null;
          eps_actual: number | null;
          revenue_estimate: number | null;
          revenue_actual: number | null;
          eps_surprise_pct: number | null;
          updated_at: string;
        };
        // Written only by the backend's earnings job.
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      market_prices: {
        Row: {
          symbol: string;
          day: string;
          close: number;
        };
        // Written only by the backend's daily prices job.
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      congress_members: {
        Row: {
          id: string;
          member_key: string;
          chamber: string;
          bioguide_id: string | null;
          first_name: string;
          last_name: string;
          full_name: string;
          party: string | null;
          state: string;
          district: string | null;
          trade_count: number;
          last_filed: string | null;
          created_at: string;
          updated_at: string;
        };
        // Written only by the backend's Congress sync.
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      congress_filings: {
        Row: {
          id: string;
          chamber: string;
          doc_id: string;
          member_id: string;
          filing_year: number;
          filed_date: string;
          source_url: string;
          status: string;
          unparsed_reason: string | null;
          unparsed_detail: string | null;
          transaction_count: number;
          parser_version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: "congress_filings_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "congress_members";
            referencedColumns: ["id"];
          },
        ];
      };
      congress_transactions: {
        Row: {
          id: string;
          filing_id: string;
          row_no: number;
          member_id: string;
          company_id: string | null;
          ticker: string | null;
          asset_name: string;
          asset_type: string | null;
          asset_class: string;
          owner: string;
          action: string;
          partial: boolean;
          transaction_date: string;
          notification_date: string | null;
          filed_date: string;
          amount_min: number;
          amount_max: number | null;
          is_amendment: boolean;
          superseded: boolean;
          description: string | null;
          subholding_of: string | null;
          flags: string[];
          trade_key: string;
          created_at: string;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: "congress_transactions_filing_id_fkey";
            columns: ["filing_id"];
            isOneToOne: false;
            referencedRelation: "congress_filings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "congress_transactions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "congress_members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "congress_transactions_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      funds: {
        Row: {
          id: string;
          cik: string;
          slug: string;
          name: string;
          manager: string | null;
          descriptor: string | null;
          website: string | null;
          logo_url: string | null;
          kind: string;
          note: string | null;
          tracked: boolean;
          selection_rank: number | null;
          selection_note: string | null;
          latest_period: string | null;
          latest_filed: string | null;
          total_value: number | null;
          positions: number | null;
          top10_pct: number | null;
          headline: Json | null;
          top_holdings: Json;
          checked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      fund_quarters: {
        Row: {
          fund_id: string;
          period: string;
          filed_date: string;
          first_filed: string;
          amended: boolean;
          total_value: number;
          positions: number;
          options_value: number;
          options_count: number;
          top1_pct: number;
          top5_pct: number;
          top10_pct: number;
          retained_pct: number | null;
          headline: Json | null;
          updated_at: string;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: "fund_quarters_fund_id_fkey";
            columns: ["fund_id"];
            isOneToOne: false;
            referencedRelation: "funds";
            referencedColumns: ["id"];
          },
        ];
      };
      stake_filings: {
        Row: {
          id: string;
          accession_number: string;
          /** As filed: "SCHEDULE 13D", "SCHEDULE 13G/A", "SC 13D/A" (before Dec 2024). */
          form: string;
          schedule: string;
          is_amendment: boolean;
          amendment_no: number | null;
          filer_cik: string | null;
          filer_name: string;
          /** Every reporting person on the cover pages: {name, cik, percent, shares}. */
          filers: Json;
          subject_cik: string;
          subject_name: string;
          company_id: string | null;
          cusip: string | null;
          class_title: string | null;
          percent_of_class: number | null;
          shares: number | null;
          event_date: string | null;
          filed_date: string;
          accepted_at: string | null;
          /** Item 4, Purpose of Transaction (13D only), as written: an excerpt. */
          purpose: string | null;
          source_format: string;
          parse_status: string;
          parse_note: string | null;
          filing_url: string;
          document_url: string | null;
          parser_version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: "stake_filings_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      fund_filings: {
        Row: {
          id: string;
          fund_id: string;
          accession: string;
          form: string;
          amendment_type: string | null;
          period: string;
          filed_date: string;
          source_url: string;
          in_effect: boolean;
          row_count: number;
          entry_total_filed: number | null;
          value_total_filed: number | null;
          totals_match: boolean | null;
          thousands_assumed: boolean;
          parser_version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: "fund_filings_fund_id_fkey";
            columns: ["fund_id"];
            isOneToOne: false;
            referencedRelation: "funds";
            referencedColumns: ["id"];
          },
        ];
      };
      securities: {
        Row: {
          cusip: string;
          ticker: string | null;
          name: string | null;
          figi: string | null;
          security_type: string | null;
          sector: string | null;
          sic: string | null;
          issuer_cik: string | null;
          company_id: string | null;
          mapped_by: string | null;
          checked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: "securities_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      fund_holdings: {
        Row: {
          id: number;
          fund_id: string;
          period: string;
          cusip: string;
          kind: string;
          share_type: string;
          value: number;
          shares: number;
          weight: number | null;
          issuer_name: string;
          title_of_class: string | null;
          source_rows: number;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: "fund_holdings_fund_id_fkey";
            columns: ["fund_id"];
            isOneToOne: false;
            referencedRelation: "funds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fund_holdings_cusip_fkey";
            columns: ["cusip"];
            isOneToOne: false;
            referencedRelation: "securities";
            referencedColumns: ["cusip"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      get_alert_preferences: {
        Args: Record<string, never>;
        Returns: Json;
      };
      set_alert_preferences: {
        Args: { p: Json };
        Returns: Json;
      };
      set_watchlist_muted: {
        Args: { p_watchlist_id: string; p_muted: boolean };
        Returns: undefined;
      };
      get_price_history: {
        Args: { target_company_id: string; days?: number };
        Returns: { day: string; close: number }[];
      };
      get_sparklines: {
        Args: { company_ids: string[]; points?: number };
        Returns: { company_id: string; days: string[]; closes: number[]; last_day: string }[];
      };
      get_market_history: {
        Args: { days?: number };
        Returns: { symbol: string; closes: number[]; last_day: string }[];
      };
      get_insider_leaders: {
        Args: { direction?: number; days?: number; max_rows?: number };
        Returns: {
          company_id: string;
          ticker: string;
          company_name: string;
          logo_url: string | null;
          buy_value: number;
          sell_value: number;
          buyers: number;
          sellers: number;
          trades: number;
          last_trade_date: string;
        }[];
      };
      get_company_financials: {
        Args: { target_company_id: string; max_rows?: number };
        Returns: {
          form: string;
          fiscal_year: number | null;
          fiscal_period: string | null;
          period_end: string | null;
          revenue: number | null;
          net_income: number | null;
        }[];
      };
      get_report_feed: {
        Args: { max_rows?: number; before?: string };
        Returns: {
          report_id: string;
          company_id: string;
          ticker: string;
          company_name: string;
          form: string;
          fiscal_year: number | null;
          fiscal_period: string | null;
          filed_at: string;
          report_score: number | null;
          score_label: string | null;
          prior_score: number | null;
          new_risks: number;
          removed_risks: number;
          logo_url: string | null;
          biggest_change: string | null;
          revenue_yoy: number | null;
        }[];
      };
      get_company_report: {
        Args: { target_company_id: string };
        Returns: Json;
      };
      get_filing_report: {
        Args: { target_report_id: string };
        Returns: Json;
      };
      get_earnings_calendar: {
        Args: { from_date?: string; to_date?: string };
        Returns: {
          company_id: string;
          ticker: string;
          company_name: string;
          logo_url: string | null;
          market_cap: number | null;
          report_date: string;
          hour: string | null;
          fiscal_year: number;
          fiscal_quarter: number;
          eps_estimate: number | null;
          eps_actual: number | null;
          eps_surprise_pct: number | null;
          revenue_estimate: number | null;
          revenue_actual: number | null;
          insider_buys_30d: number;
          insider_sells_30d: number;
          report_id: string | null;
          report_score: number | null;
        }[];
      };
      get_company_earnings: {
        Args: { target_company_id: string };
        Returns: {
          fiscal_year: number;
          fiscal_quarter: number;
          report_date: string | null;
          hour: string | null;
          period_end: string | null;
          eps_estimate: number | null;
          eps_actual: number | null;
          eps_surprise_pct: number | null;
          revenue_estimate: number | null;
          revenue_actual: number | null;
        }[];
      };
      get_insider_activity: {
        Args: { target_company_id: string; months?: number };
        Returns: {
          period_start: string;
          buy_value: number;
          sell_value: number;
          buy_shares: number;
          sell_shares: number;
          buy_count: number;
          sell_count: number;
          routine_sell_value: number;
          routine_sell_count: number;
        }[];
      };
      company_signal_breakdown: {
        Args: { target_company_id: string; as_of?: string };
        Returns: {
          insider_key: string;
          insider_name: string;
          insider_title: string | null;
          direction: number;
          trade_count: number;
          shares: number;
          total_value: number;
          weighted_value: number;
          avg_price: number | null;
          stake_change_pct: number | null;
          first_trade_date: string;
          last_trade_date: string;
          role_weight: number;
          size_factor: number;
          conviction: number;
          points: number;
        }[];
      };
      company_signal: {
        Args: { target_company_id: string; as_of?: string };
        Returns: {
          score: number;
          label: string;
          buyers: number;
          sellers: number;
          buy_value: number;
          sell_value: number;
          buy_points: number;
          sell_points: number;
          cluster_points: number;
          last_trade_date: string | null;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type PublicTables = Database["public"]["Tables"];
export type Tables<T extends keyof PublicTables> = PublicTables[T]["Row"];
