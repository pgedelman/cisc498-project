import { colors, fonts } from "../theme";
import { AppText } from "./AppText";

/**
 * Every pushed page's bar names it the same way: a small-caps label in the
 * mono face, like the ticker in a company's bar. The page itself carries the
 * name or the sentence. Use as a navigator's `headerTitle`.
 */
export function barTitle(text: string) {
  return function BarTitle() {
    return (
      <AppText accessibilityRole="header" numberOfLines={1} style={{ ...fonts.monoMedium, fontSize: 15, letterSpacing: 1.1, color: colors.text }}>
        {text.toUpperCase()}
      </AppText>
    );
  };
}
