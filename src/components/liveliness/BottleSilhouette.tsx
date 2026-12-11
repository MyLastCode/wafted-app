import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { AccordFamily, accordColor } from "../../constants/accords";
import { brand, darkColors, lightColors } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";

// The generic bottle that replaces the grey flask placeholder (Figma
// BottleCard): a two-part cap and a glass body with a bold outline in the
// ink colour (black in light mode, white in dark), liquid in the top
// accord's colour inset from the glass, and a highlight strip. Drawn at
// 40×64 and scaled.
function BottleSilhouetteBase({
  liquidFamily,
  scale = 1,
  tone,
}: {
  liquidFamily?: AccordFamily | null;
  scale?: number;
  // Force a look regardless of the app theme (e.g. on the always-dark story stage).
  tone?: "light" | "dark";
}) {
  const { theme: appTheme } = useTheme();
  const theme = tone ?? appTheme;
  const dark = theme === "dark";
  const colors = dark ? darkColors : lightColors;
  const ink = dark ? brand.white : brand.onMint;
  const glass = dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.92)";
  const liquid = liquidFamily ? accordColor(liquidFamily, theme) : colors.placeholder;

  return (
    <View
      style={{ width: 40 * scale, height: 64 * scale }}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <View
        style={[
          styles.canvas,
          // Scale from the top-left so the outer box is the real size.
          { transform: [{ scale }], transformOrigin: "top left" },
        ]}
      >
        <View style={[styles.cap, { backgroundColor: ink }]} />
        <View style={[styles.neck, { backgroundColor: ink }]} />
        <View style={[styles.body, { backgroundColor: glass, borderColor: ink }]}>
          <View style={[styles.liquid, { backgroundColor: liquid }]} />
          <View style={styles.highlight} />
        </View>
      </View>
    </View>
  );
}

export const BottleSilhouette = memo(BottleSilhouetteBase);

const styles = StyleSheet.create({
  canvas: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 40,
    height: 64,
    alignItems: "center",
  },
  cap: { width: 22, height: 10, borderRadius: 3, borderCurve: "continuous" },
  neck: { width: 14, height: 5 },
  body: {
    width: 38,
    height: 49,
    borderRadius: 9,
    borderCurve: "continuous",
    borderWidth: 2.4,
    overflow: "hidden",
    justifyContent: "flex-end",
    padding: 3,
  },
  liquid: { height: "58%", borderRadius: 5, borderCurve: "continuous" },
  highlight: {
    position: "absolute",
    left: 6,
    top: 6,
    width: 3,
    height: 28,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.75)",
  },
});
