import { LinearGradient } from "expo-linear-gradient";
import { memo } from "react";
import { View } from "react-native";
import { accordColor } from "../../constants/accords";
import { useTheme } from "../../context/ThemeContext";
import type { AuraProps } from "./AuraSizes";

export { AURA_SIZES } from "./AuraSizes";

// Web doesn't load Skia (it needs CanvasKit), so the aura is approximated
// with a soft diagonal gradient through the same accord colours.
function AuraBase({
  families,
  width,
  height,
  borderRadius = 0,
  opacity = 1,
  surface,
  style,
}: AuraProps) {
  const { theme, colors } = useTheme();
  const tints = families.slice(0, 3).map((f) => accordColor(f, theme) + "99");
  const stops = tints.length >= 2 ? tints : [tints[0] ?? colors.placeholder, surface ?? colors.card];

  return (
    <View
      style={[
        { width, height, borderRadius, overflow: "hidden", opacity, backgroundColor: surface ?? colors.card },
        style,
      ]}
      pointerEvents="none"
    >
      <LinearGradient
        colors={stops as [string, string, ...string[]]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ width, height }}
      />
    </View>
  );
}

export const Aura = memo(AuraBase);
