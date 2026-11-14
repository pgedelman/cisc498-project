import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { formatShortDay } from "../lib/format";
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
  trades: "Goes to the insider trades below",
  earnings: "Goes to earnings below",
  report: "Opens the report",
} as const;

/**
 * The company's recent story on one line down the page: each entry is a dot
 * on a rule (green or red when money moved, a ring otherwise), the day and
 * what kind of news it is, a serif line that says what happened and a quiet
 * detail. Tapping an entry opens what it refers to.
 */
export function Timeline({ entries, now, onOpen }: { entries: TimelineEntry[]; now: number; onOpen: (entry: TimelineEntry) => void }) {
  const [open, setOpen] = useState(false);
  const first = entries.slice(0, SHOWN);
  const rest = entries.slice(SHOWN, MAX);
  return (
    <View testID="company-timeline">
      {first.map((entry, i) => (
        <Row key={entry.id} entry={entry} now={now} onOpen={onOpen} first={i === 0} last={i === first.length - 1 && (rest.length === 0 || !open)} />
      ))}
      {rest.length ? (
        <>
          <Collapsible open={open}>
            {rest.map((entry, i) => (
              <Row key={entry.id} entry={entry} now={now} onOpen={onOpen} first={false} last={i === rest.length - 1} />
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

function Row({ entry, now, onOpen, first, last }: { entry: TimelineEntry; now: number; onOpen: (entry: TimelineEntry) => void; first: boolean; last: boolean }) {
  const dot = entry.tone === "buy" ? colors.buy : entry.tone === "sell" ? colors.sell : null;
  return (
    <RowPressable
      onPress={() => onOpen(entry)}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={`${formatShortDay(entry.day, now)}, ${entry.tag}. ${entry.title}. ${[entry.detail, entry.note].filter(Boolean).join(". ")}`}
      accessibilityHint={HINT[entry.target.type]}
      testID={`timeline-${entry.kind}`}
    >
      <View style={styles.rail}>
        <View style={[styles.line, first && styles.lineFirst, last && styles.lineLast]} />
        <View style={[styles.node, dot ? { backgroundColor: dot, borderColor: colors.background } : entry.upcoming ? styles.nodeUpcoming : styles.nodeRing]} />
      </View>
      <View style={styles.body}>
        <AppText variant="eyebrow" numberOfLines={1}>
          {formatShortDay(entry.day, now)}
          <AppText variant="eyebrow" color={colors.accent}>{`  ${entry.tag}`}</AppText>
          {entry.upcoming ? "  Upcoming" : ""}
        </AppText>
        <AppText variant="rowTitle" numberOfLines={2} style={styles.title}>{entry.title}</AppText>
        {entry.detail ? <AppText variant="caption" numberOfLines={1}>{entry.detail}</AppText> : null}
        {entry.note ? <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.note} testID="timeline-note">{entry.note}</AppText> : null}
      </View>
      <Ionicons
        name={entry.target.type === "form4" ? "open-outline" : entry.target.type === "report" ? "chevron-forward" : "chevron-down"}
        size={15}
        color={colors.textFaint}
        style={styles.go}
      />
    </RowPressable>
  );
}

const RAIL = 14;

const styles = themed(() => StyleSheet.create({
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
  go: { marginTop: 34, marginLeft: 10 },
  more: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter + RAIL + 14, minHeight: 44 },
  moreText: { ...fonts.medium, fontSize: 14, color: colors.textSecondary },
}));
