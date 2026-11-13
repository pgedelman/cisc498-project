/**
 * Ticker search modal. Searches tracked companies; tickers that are not
 * tracked yet can be imported from SEC EDGAR through the Edge Function.
 */

import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Platform, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAddToWatchlist, useWatchlist } from "../hooks/useWatchlist";
import { type CompanySummary, queryKeys, sanitizeSearchTerm, searchCompanies, trackTicker } from "../lib/api";
import { errorMessage } from "../lib/errors";
import { avatarGap, avatarSize, colors, fonts, gutter, radius, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { Sheet } from "./Sheet";
import { EmptyState } from "./StateViews";
import { RowPressable } from "./Touchable";
import { Divider, IconButton, TickerAvatar } from "./ui";

const TICKER_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/;

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

/**
 * Company search. By default a result is added to the watchlist; with
 * `onOpen`, tapping a result opens the company instead (header search).
 */
export function TickerSearchModal({
  visible,
  onClose,
  onOpen,
}: {
  visible: boolean;
  onClose: () => void;
  onOpen?: (company: CompanySummary) => void;
}) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const term = useDebounced(sanitizeSearchTerm(text), 250);
  const { data: watchlist } = useWatchlist();
  const add = useAddToWatchlist();

  const results = useQuery({
    queryKey: queryKeys.search(term.toUpperCase()),
    queryFn: () => searchCompanies(term),
    enabled: visible && term.length > 0,
    meta: { persist: false },
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!visible) {
      setText("");
      setMessage(null);
    }
  }, [visible]);

  const watchedIds = new Set(watchlist?.map((w) => w.company?.id).filter(Boolean));
  const candidate = term.toUpperCase();
  const exactMatch = results.data?.some((c) => c.ticker === candidate.replace(/\./g, "-"));
  const canImport = TICKER_PATTERN.test(candidate) && !results.isFetching && !exactMatch && term.length > 0;

  async function addCompany(company: CompanySummary) {
    setMessage(null);
    try {
      await add.mutateAsync(company.id);
      setMessage({ tone: "success", text: `${company.ticker} added to your watchlist.` });
    } catch (error) {
      setMessage({ tone: "error", text: errorMessage(error) });
    }
  }

  async function importTicker() {
    setImporting(true);
    setMessage(null);
    try {
      const result = await trackTicker(candidate);
      if (onOpen) {
        queryClient.invalidateQueries({ queryKey: ["search"] });
        onOpen({ id: result.companyId, ticker: result.ticker, company_name: result.ticker, cik: "" });
        return;
      }
      await add.mutateAsync(result.companyId);
      queryClient.invalidateQueries({ queryKey: ["search"] });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      setMessage({
        tone: "success",
        text: `${result.ticker} is now tracked (${result.imported} recent filings imported) and on your watchlist.`,
      });
    } catch (error) {
      setMessage({ tone: "error", text: errorMessage(error) });
    } finally {
      setImporting(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      header={
        <View style={[styles.header, Platform.OS === "ios" && styles.headerNative]}>
          <AppText variant="title">{onOpen ? "Search" : "Add a stock"}</AppText>
          <IconButton icon="close" label="Close" onPress={onClose} size={26} />
        </View>
      }
    >
      <View style={[styles.container, { paddingBottom: insets.bottom + spacing.lg }]}>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="Ticker or company name"
            placeholderTextColor={colors.placeholder}
            style={styles.input}
            returnKeyType="search"
            maxFontSizeMultiplier={1.3}
            accessibilityLabel="Search by ticker or company name"
          />
          {results.isFetching ? <ActivityIndicator color={colors.textMuted} /> : null}
        </View>

        {message ? (
          <AppText variant="caption" color={message.tone === "error" ? colors.sell : colors.buy} style={styles.message}>
            {message.text}
          </AppText>
        ) : null}

        <FlatList
          data={results.data ?? []}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={Separator}
          renderItem={({ item }) => {
            const watched = watchedIds.has(item.id);
            return (
              <RowPressable
                bleed={gutter}
                style={styles.row}
                disabled={onOpen ? false : watched || add.isPending}
                onPress={() => (onOpen ? onOpen(item) : addCompany(item))}
                accessibilityRole="button"
                accessibilityLabel={`${onOpen ? "Open" : watched ? "Already watching" : "Add"} ${item.ticker}, ${item.company_name}`}
              >
                <TickerAvatar ticker={item.ticker} />
                <View style={styles.rowText}>
                  <AppText variant="bodyStrong">{item.ticker}</AppText>
                  <AppText variant="caption" numberOfLines={1}>
                    {item.company_name}
                  </AppText>
                </View>
                {onOpen ? null : (
                  <Ionicons
                    name={watched ? "checkmark-circle" : "add-circle"}
                    size={28}
                    color={watched ? colors.textMuted : colors.primary}
                  />
                )}
              </RowPressable>
            );
          }}
          ListEmptyComponent={
            term.length === 0 ? (
              <EmptyState
                compact
                flush
                label={onOpen ? "Search" : "Add a stock"}
                title="Find a company"
                message="Type a ticker or part of a name. Any US ticker that is not tracked yet can be imported from the SEC."
              />
            ) : !results.isFetching && !canImport ? (
              <EmptyState
                compact
                flush
                label="No match"
                title={`Nothing matches \u201C${term}\u201D`}
                message="Try the ticker, or fewer letters of the company's name."
              />
            ) : null
          }
          ListFooterComponent={
            canImport ? (
              <View style={styles.importBox}>
                <AppText variant="caption">
                  {candidate} isn’t tracked yet. Import its recent Form 4 filings from SEC EDGAR?
                </AppText>
                <Button
                  title={importing ? "Importing from SEC…" : `Track ${candidate}`}
                  icon="cloud-download-outline"
                  loading={importing}
                  onPress={importTicker}
                />
              </View>
            ) : null
          }
        />
      </View>
    </Sheet>
  );
}

/** The same inset hairline as every other list: from where the text starts. */
function Separator() {
  return <Divider inset={avatarSize + avatarGap} />;
}

const styles = themed(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, paddingHorizontal: gutter, gap: spacing.md },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingLeft: gutter,
    paddingRight: gutter - 10,
    paddingBottom: spacing.md + spacing.xs,
  },
  // The system sheet has no handle strip above the title.
  headerNative: { paddingTop: spacing.lg },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
  },
  input: { flex: 1, minHeight: 52, color: colors.text, ...fonts.regular, fontSize: 17, outlineWidth: 0 },
  message: { paddingHorizontal: 2 },
  list: { paddingBottom: spacing.xl },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    minHeight: 72,
    gap: avatarGap,
  },
  rowText: { flex: 1, gap: 2 },
  importBox: {
    marginTop: spacing.lg,
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
  },
}));
