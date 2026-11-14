import { useEffect, useState } from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";
import { SHARE_CARD, type ShareCardSpec } from "../lib/shareCard";
import { imageShareVerb, shareCardImage, shareCardText, webCanShareFiles } from "../lib/shareImage";
import { colors, gutter, radius, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { Sheet } from "./Sheet";
import { Touchable } from "./Touchable";
import { Skeleton } from "./ui";

type Card = { base64: string; bytes: Uint8Array };

/**
 * The share sheet for a trade or a filing: the card as it will be sent, one
 * button that hands the image to the system share sheet (a download on a
 * desktop browser), and the plain-text share under it. If the image cannot
 * be drawn the text share is still there.
 */
export function ShareCardSheet({ spec, visible, onClose }: { spec: ShareCardSpec | null; visible: boolean; onClose: () => void }) {
  const { height } = useWindowDimensions();
  const [card, setCard] = useState<Card | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const key = spec ? spec.fileName + spec.eyebrow : "";

  useEffect(() => {
    if (!visible || !spec) return;
    let cancelled = false;
    setCard(null);
    setFailed(false);
    setNote(null);
    // The drawing module (and Skia's text shaping) is loaded only when a card is asked for.
    import("../lib/shareCardDraw")
      .then((m) => m.renderShareCard(spec))
      .then((c) => {
        if (!cancelled) setCard(c);
      })
      .catch((error) => {
        console.warn("[share] card could not be drawn", error);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, key]);

  if (!spec) return null;
  // Tall enough to judge, short enough to leave the buttons on screen.
  const previewH = Math.min(380, Math.max(220, height - 420));
  const previewW = (previewH * SHARE_CARD.width) / SHARE_CARD.height;

  const shareImage = async () => {
    if (!card || busy) return;
    setBusy(true);
    try {
      const outcome = await shareCardImage(card.bytes, spec.fileName, spec.message);
      if (outcome === "unavailable") setNote("This phone cannot share images. The text is below.");
      else if (outcome === "saved") setNote("Saved to your downloads.");
      else onClose();
    } catch (error) {
      console.warn("[share] image share failed", error);
      setNote("The image could not be shared. The text is below.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} detent="content" testID="share-sheet">
      <View style={styles.sheet}>
        <AppText variant="heading" accessibilityRole="header">Share</AppText>
        <View style={[styles.preview, { width: previewW, height: previewH }]}>
          {card ? (
            <Image
              source={{ uri: `data:image/png;base64,${card.base64}` }}
              style={{ width: previewW, height: previewH }}
              accessibilityLabel={`Share card: ${spec.message}`}
              testID="share-card"
            />
          ) : failed ? (
            <View style={styles.failed}>
              <AppText variant="eyebrow" color={colors.accent}>Not drawn</AppText>
              <AppText variant="caption">The image could not be made. You can still share the text.</AppText>
            </View>
          ) : (
            <Skeleton width={previewW} height={previewH} radius={0} />
          )}
        </View>
        <Button
          title={imageShareVerb(undefined, webCanShareFiles())}
          icon="share-outline"
          onPress={shareImage}
          disabled={!card}
          loading={busy}
          testID="share-image"
        />
        <Touchable
          onPress={() => shareCardText(spec.message).then(onClose)}
          haptic="tick"
          style={styles.text}
          accessibilityRole="button"
          accessibilityLabel="Share as text"
          testID="share-text"
        >
          <AppText variant="bodyStrong">Share as text</AppText>
        </Touchable>
        {note ? <AppText variant="caption" style={styles.note}>{note}</AppText> : null}
      </View>
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  sheet: { paddingHorizontal: gutter, paddingTop: spacing.xs, paddingBottom: spacing.lg, gap: spacing.md },
  preview: { alignSelf: "center", borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.surfaceRecessed, ...(colors.shadowFloat === "none" ? null : { boxShadow: colors.shadowFloat }) },
  failed: { flex: 1, justifyContent: "center", padding: spacing.lg, gap: spacing.sm },
  text: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  note: { textAlign: "center" },
}));
