import { memo, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { memberInitials, memberPhotoUrls } from "../lib/congressPhoto";
import { colors, fonts, themed } from "../theme";
import { AppText } from "./AppText";

/**
 * How many of a member's portrait addresses have already failed in this run
 * of the app, by Bioguide id. A list shows the same member on many rows and
 * recycles them while scrolling: without this each row would ask again for a
 * picture that is known not to exist before falling back.
 */
const failed = new Map<string, number>();
/** For tests: forget which portraits failed. */
export function resetMemberPhotos() {
  failed.clear();
}

/**
 * A member of Congress's official portrait in a circle, or their initials
 * when there is none. The picture is asked for at the size it is drawn (the
 * system keeps a decoded copy that small) and from the device's cache when
 * it has one; the component is memoised, so a row redrawing does not touch it.
 */
export const MemberPhoto = memo(function MemberPhoto({
  member,
  size,
}: {
  member: { bioguide_id?: string | null; first_name?: string | null; last_name?: string | null; full_name?: string | null };
  size: number;
}) {
  // Which address is being tried: when one fails the next is, and past the last the initials show.
  const id = member.bioguide_id ?? "";
  const [attempt, setAttempt] = useState(() => failed.get(id) ?? 0);
  const uri = memberPhotoUrls(member.bioguide_id)[attempt];
  const next = () => {
    if (id) failed.set(id, Math.max(failed.get(id) ?? 0, attempt + 1));
    setAttempt((n) => n + 1);
  };
  const shape = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.box, shape]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="member-photo">
      {uri ? (
        // Portraits are 225 by 275: fill the circle from the top so the face stays in it.
        <Image
          source={{ uri, cache: "force-cache", width: 225, height: 275 }}
          style={{ width: size, height: size * (275 / 225) }}
          resizeMode="cover"
          // Android: decode at the drawn size, and no cross-fade on every recycled row.
          resizeMethod="resize"
          fadeDuration={0}
          onError={next}
        />
      ) : (
        <AppText allowFontScaling={false} style={[styles.initials, { fontSize: size * 0.36, lineHeight: size }]}>{memberInitials(member)}</AppText>
      )}
    </View>
  );
}, (a, b) => a.size === b.size && a.member.bioguide_id === b.member.bioguide_id && a.member.full_name === b.member.full_name);

const styles = themed(() => StyleSheet.create({
  box: { overflow: "hidden", backgroundColor: colors.surfaceRaised, alignItems: "center", justifyContent: "flex-start" },
  initials: { ...fonts.semibold, color: colors.textSecondary, textAlign: "center" },
}));
