import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { memberInitials, memberPhotoUrls } from "../lib/congressPhoto";
import { colors, fonts, themed } from "../theme";
import { AppText } from "./AppText";

/** A member of Congress's official portrait in a circle, or their initials when there is none. */
export function MemberPhoto({
  member,
  size,
}: {
  member: { bioguide_id?: string | null; first_name?: string | null; last_name?: string | null; full_name?: string | null };
  size: number;
}) {
  // Which address is being tried: when one fails the next is, and past the last the initials show.
  const [attempt, setAttempt] = useState(0);
  const uri = memberPhotoUrls(member.bioguide_id)[attempt];
  const shape = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.box, shape]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="member-photo">
      {uri ? (
        // Portraits are 225 by 275: fill the circle from the top so the face stays in it.
        <Image source={{ uri }} style={{ width: size, height: size * (275 / 225) }} resizeMode="cover" onError={() => setAttempt((n) => n + 1)} />
      ) : (
        <AppText allowFontScaling={false} style={[styles.initials, { fontSize: size * 0.36, lineHeight: size }]}>{memberInitials(member)}</AppText>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  box: { overflow: "hidden", backgroundColor: colors.surfaceRaised, alignItems: "center", justifyContent: "flex-start" },
  initials: { ...fonts.semibold, color: colors.textSecondary, textAlign: "center" },
}));
