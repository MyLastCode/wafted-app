import { StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { fonts } from "../../constants/fonts";
import { brand } from "../../constants/theme";
import { Text } from "../ui/Text";
import { TrailMark } from "./TrailMark";

type Props = {
  variant?: "lockup" | "mark" | "wordmark";
  // Mark height in pt. The wordmark is set at the same size.
  size?: number;
  markColor?: string;
  wordmarkColor?: string;
  style?: StyleProp<ViewStyle>;
};

// wafted logo. Don't stretch, outline or recolour the trails; leave clear
// space equal to the mark height around it. The lockup is never narrower
// than 96 pt.
export function Logo({
  variant = "lockup",
  size = 32,
  markColor = brand.trailMint,
  wordmarkColor = brand.white,
  style,
}: Props) {
  const wordmark = (
    <Text
      style={[
        styles.wordmark,
        {
          color: wordmarkColor,
          fontSize: size,
          lineHeight: size * 1.15,
          letterSpacing: size * 0.02,
        },
      ]}
      numberOfLines={1}
    >
      wafted
    </Text>
  );

  if (variant === "mark") {
    return (
      <View style={style} accessible accessibilityRole="image" accessibilityLabel="wafted">
        <TrailMark size={size} color={markColor} />
      </View>
    );
  }
  if (variant === "wordmark") {
    return (
      <View style={style} accessible accessibilityRole="image" accessibilityLabel="wafted">
        {wordmark}
      </View>
    );
  }
  return (
    <View
      style={[styles.lockup, { gap: size * 0.23, minWidth: 96 }, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="wafted"
    >
      <TrailMark size={size} color={markColor} />
      {wordmark}
    </View>
  );
}

const styles = StyleSheet.create({
  lockup: { flexDirection: "row", alignItems: "center" },
  // The wordmark is always lowercase Outfit Light.
  wordmark: { fontFamily: fonts.light, includeFontPadding: false },
});
