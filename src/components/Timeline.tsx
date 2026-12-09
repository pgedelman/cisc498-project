import { Ionicons } from "@expo/vector-icons";
import { dayOf, dayWord } from "../lib/dates";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import type { InsiderRef } from "../lib/insider";
import type { TimelineEntry } from "../lib/timeline";
import { colors, fonts, gutter, themed } from "../theme";
import { AppText } from "./AppText";
import { Collapsible } from "./Collapsible";
import { RowPressable, Touchable } from "./Touchable";

/** Entries on show before "Show earlier". */
const SHOWN = 6;
const MAX = 30;

const HINT = {
  form4: "Opens the Form 4 on SEC EDGAR",
  trades: "Opens the insider trades",
  earnings: "Opens the earnings",
  report: "Opens the report",
} as const;

/**
 * The company's recent story on one line down the page: each entry is a dot
 * on a rule (green or red when money moved, a ring otherwise), the day and
 * what kind of news it is, a serif line that says what happened and a quiet
 * detail. Tapping an entry opens what it refers to.
 */
export function Timeline({
  entries,
  now,
  onOpen,
  onOpenInsider,
}: {
  entries: TimelineEntry[];
  now: number;
  onOpen: (entry: TimelineEntry) => void;
  /** Makes the name under a single insider's trade a link to their profile. */
  onOpenInsider?: (ref: InsiderRef) => void;
}) {
  const [open, setOpen] = useState(false);
  const first = entries.slice(0, SHOWN);
  const rest = entries.slice(SHOWN, MAX);
  return (
    <View testID="company-timeline">
      {first.map((entry, i) => (
        <Row key={entry.id} entry={entry} now={now} onOpen={onOpen} onOpenInsider={onOpenInsider} first={i === 0} last={i === first.length - 1 && (rest.length === 0 || !open)} />
      ))}
      {rest.length ? (
        <>
          <Collapsible open={open}>
            {rest.map((entry, i) => (
              <Row key={entry.id} entry={entry} now={now} onOpen={onOpen} onOpenInsider={onOpenInsider} first={false} last={i === rest.length - 1} />
            ))}
          </Collapsible>
          <Touchable
            onPress={() => setOpen((v) => !v)}
            haptic="tick"
            style={styles.more}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            testID="timeline-more"
          >
            <AppText style={styles.moreText}>{open ? "Show fewer" : `Show ${rest.length} earlier`}</AppText>
            <Ionicons name={open ? "chevron-up" : "chevron-down"} size={15} color={colors.textMuted} />
          </Touchable>
        </>
      ) : null}
    </View>
  );
}

function Row({
  entry,
  now,
  onOpen,
  onOpenInsider,
  first,
  last,
}: {
  entry: TimelineEntry;
  now: number;
  onOpen: (entry: TimelineEntry) => void;
  onOpenInsider?: (ref: InsiderRef) => void;
  first: boolean;
  last: boolean;
}) {
  const dot = entry.tone === "buy" ? colors.buy : entry.tone === "sell" ? colors.sell : null;
  // A single insider's trade: their name is its own link, the rest of the detail follows it.
  const person = onOpenInsider && entry.insider && entry.detail?.startsWith(entry.insider.label) ? entry.insider : null;
  const openPerson = () => person && onOpenInsider?.(person.ref);
  return (
    <RowPressable
      onPress={() => onOpen(entry)}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={`${dayWord(entry.day, dayOf(now))}, ${entry.tag}. ${entry.title}. ${[entry.detail, entry.note].filter(Boolean).join(". ")}`}
      accessibilityHint={HINT[entry.target.type]}
      accessibilityActions={person ? [{ name: "insider", label: `Open ${person.label}'s profile` }] : undefined}
      onAccessibilityAction={person ? (e) => { if (e.nativeEvent.actionName === "insider") openPerson(); } : undefined}
      testID={`timeline-${entry.kind}`}
    >
      <View style={styles.rail}>
        <View style={[styles.line, first && styles.lineFirst, last && styles.lineLast]} />
        <View style={[styles.node, dot ? { backgroundColor: dot, borderColor: colors.background } : entry.upcoming ? styles.nodeUpcoming : styles.nodeRing]} />
      </View>
      <View style={styles.body}>
        {/* The day is data (mono); the kind of entry is a word (Geist, in brass). */}
        <AppText variant="eyebrow" numberOfLines={1}>
          {dayWord(entry.day, dayOf(now))}
          <AppText variant="tag" color={colors.accent} style={styles.kind}>{`  ${entry.tag.charAt(0).toUpperCase()}${entry.tag.slice(1).toLowerCase()}`}</AppText>
          {entry.upcoming ? <AppText variant="tag" style={styles.kind}>{"  Upcoming"}</AppText> : null}
        </AppText>
        <AppText variant="rowTitle" numberOfLines={2} style={styles.title}>{entry.title}</AppText>
        {person ? (
          <View style={styles.detailRow}>
            <Touchable
              // On the web a click would also reach the row around it: the name's tap is its own.
              onPress={(e) => {
                e?.stopPropagation?.();
                openPerson();
              }}
              haptic="tick"
              scale={0.98}
              // 19pt of text and 13pt above and below it: a 45pt target that does not change the row.
      hitSlop={{ top: 13, bottom: 13, left: 6, right: 10 }}
              style={styles.person}
              accessibilityRole="link"
              accessibilityLabel={`${person.label}, insider profile`}
              testID="timeline-person"
            >
              <AppText variant="caption" color={colors.textSecondary} numberOfLines={1} style={styles.personText}>{person.label}</AppText>
            </Touchable>
            <AppText variant="caption" numberOfLines={1} style={styles.detailRest}>{entry.detail!.slice(person.label.length).trimStart()}</AppText>
          </View>
        ) : entry.detail ? <AppText variant="caption" numberOfLines={2}>{entry.detail}</AppText> : null}
        {entry.note ? <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.note} testID="timeline-note">{entry.note}</AppText> : null}
      </View>
      <Ionicons
        name={entry.target.type === "form4" ? "open-outline" : "chevron-forward"}
        size={15}
        color={colors.textFaint}
        style={styles.go}
      />
    </RowPressable>
  );
}

const RAIL = 14;

const styles = themed(() => StyleSheet.create({
  // A word beside a mono date: the line keeps the date's 16pt.
  kind: { lineHeight: 16, textTransform: "none", letterSpacing: 0.05 },
  row: { flexDirection: "row", paddingHorizontal: gutter, minHeight: 64 },
  rail: { width: RAIL, alignItems: "center", marginRight: 14 },
  line: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: colors.border },
  lineFirst: { top: 18 },
  lineLast: { bottom: undefined, height: 18 },
  node: { width: 11, height: 11, borderRadius: 6, marginTop: 13, borderWidth: 2 },
  nodeRing: { backgroundColor: colors.background, borderColor: colors.textMuted },
  nodeUpcoming: { backgroundColor: colors.background, borderColor: colors.accent },
  body: { flex: 1, minWidth: 0, paddingTop: 10, paddingBottom: 14 },
  title: { marginTop: 3, marginBottom: 1 },
  note: { marginTop: 2 },
  detailRow: { flexDirection: "row", alignItems: "center", minWidth: 0 },
  person: { flexShrink: 1, maxWidth: "78%" },
  personText: { flexShrink: 1 },
  detailRest: { flexShrink: 1, minWidth: 0, marginLeft: 4 },
  go: { marginTop: 34, marginLeft: 10 },
  more: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter + RAIL + 14, minHeight: 44 },
  moreText: { ...fonts.medium, fontSize: 15, lineHeight: 21, color: colors.textSecondary },
}));
