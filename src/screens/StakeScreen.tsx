import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { memo, useCallback, useMemo, useState } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { useHeaderSpace } from "../components/Frosted";
import { Collapsible } from "../components/Collapsible";
import { FundLogo } from "../components/FundLogo";
import { InfoButton } from "../components/InfoButton";
import { PairMark } from "../components/PairMark";
import { InsiderSkeleton } from "../components/Skeletons";
import { StakeRow } from "../components/StakeRow";
import { EmptyState, ErrorState } from "../components/StateViews";
import { RowPressable } from "../components/Touchable";
import { cardStyle, RowDivider, TickerAvatar, useBottomSpace } from "../components/ui";
import { blockGap, DetailHeader, sectionGap } from "../components/DetailSection";
import { ShareRing, StatFigure } from "../components/viz";
import { useBound } from "../hooks/useBound";
import { useNow } from "../hooks/useNow";
import { useFilerStakes, useOpenStake, useStake } from "../hooks/useStakes";
import { dayOf, fullDay } from "../lib/dates";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { bindLast, formatShares, sentenceCase } from "../lib/format";
import { filerName, purposeQuote, type Stake, stakeFigure, stakeHeadline, stakePercent, scheduleTag } from "../lib/stakes";
import type { AppStackParamList } from "../navigation/types";
import { HERO_LOGO } from "../components/HeroFlight";
import { avatarSize, colors, fonts, gutter, motion, spacing, themed } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "Stake">;

/** The ring that holds the stake's figure: wide enough for "58.3%" in the heading serif with "of the class" under it. */
const STAKE_RING = 104;

/** A class of shares as the filing names it, in sentence case when it was typed in capitals ("COMMON STOCK"). */
export function classWords(title: string | null | undefined): string | undefined {
  const text = (title ?? "").trim();
  if (!text) return undefined;
  return text === text.toUpperCase() ? sentenceCase(text.toLowerCase()) : text;
}

/** What 13D and 13G mean: behind the ⓘ beside the short label under the headline. */
export const SCHEDULE_NOTES = [
  "Anyone who comes to own more than 5% of a company's shares must tell the SEC within days, on Schedule 13D or 13G.",
  "13D is the activist's form: the holder may try to influence the company, and must say why (Item 4, the purpose, below).",
  "13G is the passive form: the holder says it does not mean to influence the company. Index funds and other large investors file it.",
];

/** One of the filer's other stakes: the page is about the filer, so the row names the company instead. */
const OtherRow = memo(function OtherRow({ stake, today, onOpen }: { stake: Stake; today: string; onOpen: (s: Stake) => void }) {
  const press = useBound(stake, onOpen);
  return <StakeRow stake={stake} today={today} onPress={press} variant="filer" />;
});

/**
 * One 5% stake filing: who, in which company, how much of it, activist or
 * passive, and for a 13D the filer's own words on why (Item 4), with the
 * filing one tap away on EDGAR. Then the filer's other stakes.
 */
export function StakeScreen({ route, navigation }: Props) {
  // On an iPhone the header is frosted and the page starts under it: what does not scroll starts below it.
  const headerSpace = useHeaderSpace();
  const stakeId = route.params?.stakeId ?? "";
  const stake = useStake(stakeId);
  const s = stake.data ?? null;
  const filer = useFilerStakes(s?.filer_cik);
  const now = useNow();
  const today = dayOf(now);
  const bottom = useBottomSpace();
  const openStake = useOpenStake();
  const openOther = useCallback((o: Stake) => openStake(o.id), [openStake]);
  const others = useMemo(() => (filer.data ?? []).filter((o) => o.id !== s?.id).slice(0, 12), [filer.data, s?.id]);

  if (waitingForConnection(stake)) return <View style={[styles.state, { paddingTop: headerSpace }]}><ErrorState message={OFFLINE_MESSAGE} onRetry={() => stake.refetch()} /></View>;
  if (stake.isPending) return <ScrollView style={styles.page}><InsiderSkeleton /></ScrollView>;
  if (stake.notSwitchedOn) {
    return (
      <View style={[styles.state, { paddingTop: headerSpace }]}>
        <EmptyState label="Not switched on yet" title="5% stakes aren't switched on yet" message="The backend that reads Schedule 13D and 13G filings from the SEC has not been set up yet." />
      </View>
    );
  }
  if (stake.isError) return <View style={[styles.state, { paddingTop: headerSpace }]}><ErrorState message={errorMessage(stake.error)} onRetry={() => stake.refetch()} /></View>;
  if (!s) return <View style={[styles.state, { paddingTop: headerSpace }]}><EmptyState label="Not found" title="This filing isn't on record" message="It may have been replaced by a newer reading of the same filing." /></View>;

  const who = filerName(s.filer_name);
  const label = [
    s.form.replace(/^SC /, "Schedule ").replace(/^SCHEDULE /, "Schedule "),
    s.amendment_no ? `Amendment ${s.amendment_no}` : s.is_amendment ? "Amendment" : null,
    `filed ${fullDay(s.filed_date)}`,
  ].filter(Boolean).join(" · ");
  const pct = stakePercent(s.percent_of_class);
  const figure = stakeFigure(s);
  const classTitle = classWords(s.class_title);
  // What the ring says to a screen reader: the share and what it is a share of, or that the app could not read it.
  const ringSpoken =
    figure.kind === "unknown"
      ? "The share of the class could not be read from this filing"
      : figure.kind === "exited"
        ? `No shares left: ${pct} of ${classTitle ?? "the class"}`
        : `${pct} of ${classTitle ?? "the class"}`;
  const company = s.company;
  const persons = s.filers.filter((f) => f.name);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={styles.page} contentContainerStyle={{ paddingBottom: bottom }} testID="stake-page">
      <View style={styles.hero}>
        <PairMark
          who={<FundLogo name={who} size={HERO_LOGO} />}
          what={company ? <TickerAvatar ticker={company.ticker} logoUrl={company.logo_url} size={HERO_LOGO} /> : undefined}
        />
        <AppText variant="tag" color={colors.accent} style={styles.inset} numberOfLines={3}>{label}</AppText>
        <AppText variant="lead" accessibilityRole="header" style={[styles.inset, styles.lead]} testID="stake-headline">{bindLast(`${stakeHeadline(s)}.`)}</AppText>
        <View style={[styles.inset, styles.byline]}>
          <AppText variant="label" color={s.schedule === "13D" ? colors.accent : colors.textSecondary} testID="stake-kind">
            {s.schedule === "13D" ? "Activist · 13D" : "Passive · 13G"}
          </AppText>
          <InfoButton title="13D and 13G" lines={SCHEDULE_NOTES} />
        </View>
      </View>

      {/* The stake as a picture: the ring's arc is the share of the class, and it holds the figure. Beside it, what the share is made of and the day it is from. */}
      <View style={styles.figures} testID="stake-figures">
        <ShareRing percent={s.percent_of_class} size={STAKE_RING} thickness={5} accessibilityLabel={ringSpoken} testID="stake-ring">
          <AppText variant="heading" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} color={figure.kind === "unknown" ? colors.textMuted : undefined} testID="stake-percent">
            {pct ?? "—"}
          </AppText>
          <AppText variant="micro">of the class</AppText>
        </ShareRing>
        <View style={styles.beside}>
          <StatFigure value={s.shares !== null ? formatShares(s.shares) : "Not read"} label="Shares" note={classTitle} tone={s.shares !== null ? "ink" : "muted"} delay={motion.stagger} />
          {/* The day it was filed is in the label above: said once. */}
          <StatFigure value={s.event_date ? fullDay(s.event_date) : "Not read"} label="Date of the stake" tone={s.event_date ? "ink" : "muted"} delay={motion.stagger * 2} />
        </View>
      </View>

      {s.parse_status !== "parsed" ? (
        <AppText variant="micro" style={[styles.inset, styles.note]}>
          Some figures could not be read from this filing. The filing itself has them: open it below.
        </AppText>
      ) : null}

      {s.schedule === "13D" ? (
        <View style={styles.section}>
          <DetailHeader title="Purpose" right={<AppText variant="caption">In the filer's words</AppText>} style={styles.inset} />
          {s.purpose ? (
            <Purpose text={s.purpose} who={who} />
          ) : (
            <AppText variant="caption" style={styles.inset}>
              {s.is_amendment ? "This amendment does not restate the purpose. The first 13D and earlier amendments say it." : "The purpose could not be read from this filing. Open it below."}
            </AppText>
          )}
        </View>
      ) : null}

      {persons.length > 1 ? (
        <View style={styles.section}>
          <DetailHeader title="Who filed" right={<AppText variant="tag">{`${persons.length} reporting`}</AppText>} style={styles.inset} />
          {persons.map((p, i) => (
            <View key={`${p.cik ?? p.name}-${i}`}>
              {i > 0 ? <RowDivider /> : null}
              <View style={styles.person} accessible accessibilityLabel={`${filerName(p.name)}${p.percent !== null ? `, ${stakePercent(p.percent)}` : ""}`}>
                <AppText variant="body" numberOfLines={2} style={styles.personName}>{filerName(p.name)}</AppText>
                <AppText variant="figure" tabular>{stakePercent(p.percent) ?? "—"}</AppText>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.section}>
        {company ? (
          <RowPressable
            style={styles.link}
            onPress={() => navigation.navigate("CompanyDetail", { companyId: company.id, ticker: company.ticker })}
            accessibilityRole="button"
            accessibilityLabel={`Open ${company.ticker}, ${company.company_name}`}
            testID="stake-open-company"
          >
            <TickerAvatar ticker={company.ticker} logoUrl={company.logo_url} />
            <View style={styles.linkText}>
              <AppText variant="bodyStrong">{company.ticker}</AppText>
              <AppText variant="caption" numberOfLines={1}>{company.company_name}</AppText>
            </View>
            <Ionicons name="chevron-forward" size={15} color={colors.textFaint} />
          </RowPressable>
        ) : null}
        <RowDivider />
        <RowPressable
          style={styles.link}
          onPress={() => Linking.openURL(s.document_url ?? s.filing_url)}
          accessibilityRole="link"
          accessibilityLabel={`Read the filing on SEC EDGAR, ${scheduleTag(s)} filed ${fullDay(s.filed_date)}`}
          testID="stake-open-filing"
        >
          <View style={styles.edgar}><Ionicons name="document-text-outline" size={20} color={colors.text} /></View>
          <View style={styles.linkText}>
            <AppText variant="bodyStrong">Read the filing</AppText>
            <AppText variant="caption" numberOfLines={1}>{`SEC EDGAR · ${s.accession_number}`}</AppText>
          </View>
          <Ionicons name="open-outline" size={16} color={colors.textFaint} />
        </RowPressable>
      </View>

      {others.length ? (
        <View style={styles.section}>
          <DetailHeader title={`${who}'s other stakes`} style={styles.inset} />
          {others.map((o, i) => (
            <View key={o.id}>
              {i > 0 ? <RowDivider /> : null}
              <OtherRow stake={o} today={today} onOpen={openOther} />
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

/**
 * Item 4 as a pull-quote: the filer's first point in the serif, the legal
 * frame taken off ("Item 4 ... is hereby amended ..."), word for word (see
 * `purposeQuote`). The whole text waits behind "Read the full filing text"
 * and opens in place.
 */
function Purpose({ text, who }: { text: string; who: string }) {
  const [open, setOpen] = useState(false);
  const q = purposeQuote(text);
  if (!q) return null;
  return (
    <View testID="stake-purpose">
      <View style={styles.pull} accessible accessibilityLabel={`Purpose of the transaction, in the filer's words: ${q.quote}`}>
        <AppText style={styles.pullMark} allowFontScaling={false} accessibilityElementsHidden importantForAccessibility="no">{"“"}</AppText>
        <AppText variant="story" style={styles.pullText} testID="stake-purpose-quote">{bindLast(q.quote)}</AppText>
        <View style={styles.pullSource}>
          <View style={styles.pullRule} />
          <AppText variant="caption" numberOfLines={2} style={styles.flexShrink}>{`${who}, Item 4 of the filing`}</AppText>
        </View>
      </View>
      {q.more ? (
        <>
          <RowPressable
            style={styles.more}
            onPress={() => setOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={open ? "Hide the full filing text" : "Read the full filing text"}
            testID="stake-purpose-more"
          >
            <AppText variant="bodyStrong">{open ? "Hide the full filing text" : "Read the full filing text"}</AppText>
            <Ionicons name={open ? "chevron-up" : "chevron-down"} size={15} color={colors.textMuted} />
          </RowPressable>
          <Collapsible open={open}>
            <View style={[cardStyle("inset"), styles.full]} testID="stake-purpose-full">
              <AppText variant="body" color={colors.textSecondary} selectable>{q.full}</AppText>
            </View>
          </Collapsible>
        </>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  state: { flex: 1, backgroundColor: colors.background, justifyContent: "center" },
  hero: { paddingTop: spacing.lg },
  inset: { paddingHorizontal: gutter },
  lead: { marginTop: spacing.sm },
  byline: { marginTop: spacing.sm, flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44 },
  // The ring with the stake in it, and beside it the two figures the filing gives with it. On the page, no card.
  figures: { flexDirection: "row", alignItems: "center", gap: spacing.xl, marginHorizontal: gutter, marginTop: sectionGap - spacing.sm },
  beside: { flex: 1, minWidth: 0, gap: blockGap },
  note: { marginTop: spacing.md },
  section: { marginTop: sectionGap },
  // The same pull-quote as a filing report's: a brass mark, the words in the serif, a short brass rule before the source.
  pull: { paddingHorizontal: gutter, paddingTop: 2 },
  pullMark: { ...fonts.serif, fontSize: 64, lineHeight: 64, height: 32, color: colors.accent, marginLeft: -2 },
  pullText: {},
  pullSource: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 },
  pullRule: { width: 22, height: 1, backgroundColor: colors.accent },
  flexShrink: { flexShrink: 1 },
  more: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, paddingHorizontal: gutter, minHeight: 48, marginTop: spacing.md },
  full: { marginHorizontal: gutter, marginBottom: spacing.sm },
  person: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: gutter, minHeight: 52, paddingVertical: spacing.sm },
  personName: { flex: 1 },
  link: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: gutter, minHeight: 64, paddingVertical: spacing.sm },
  linkText: { flex: 1, gap: 2 },
  edgar: { width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceRaised },
}));
