import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { AccordFamily, accordColor } from "../../constants/accords";
import { useTheme } from "../../context/ThemeContext";

// The generic bottle that replaces the grey flask placeholder: cap, collar,
// glass body with a hairline edge, liquid in the top accord's colour, and a
// highlight strip. Drawn at 40×64 and scaled.
function BottleSilhouetteBase({
  liquidFamily,
  scale = 1,
}: {
  liquidFamily?: AccordFamily | null;
  scale?: number;
}) {
  const { theme, colors } = useTheme();
  const dark = theme === "dark";
  const glass = dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.5)";
  const edge = dark ? "rgba(255,255,255,0.28)" : "rgba(11,11,12,0.22)";
  const liquid = liquidFamily ? accordColor(liquidFamily, theme) : colors.placeholder;

  return (
    <View
      style={{ width: 40 * scale, height: 64 * scale, alignItems: "center" }}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <View
        style={{
          width: 40,
          height: 64,
          alignItems: "center",
          transform: [{ scale }],
          // Scale from the top-left so the outer box is the real size.
          transformOrigin: "top left",
          position: "absolute",
          left: 0,
          top: 0,
        }}
      >
        {/* Cap */}
        <View style={[styles.cap, { backgroundColor: dark ? "#3A3E41" : "#2A2D2F" }]} />
        {/* Collar */}
        <View style={[styles.collar, { backgroundColor: dark ? "#8A9093" : "#B9BEC0" }]} />
        {/* Glass body */}
        <View style={[styles.body, { backgroundColor: glass, borderColor: edge }]}>
          <View style={[styles.liquid, { backgroundColor: liquid }]} />
          <View style={styles.highlight} />
        </View>
      </View>
    </View>
  );
}

export const BottleSilhouette = memo(BottleSilhouetteBase);

const styles = StyleSheet.create({
  cap: { width: 14, height: 11, borderRadius: 3, borderCurve: "continuous" },
  collar: { width: 10, height: 4, borderRadius: 1 },
  body: {
    width: 40,
    height: 49,
    borderRadius: 9,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  liquid: { height: "66%", opacity: 0.92 },
  highlight: {
    position: "absolute",
    left: 6,
    top: 6,
    width: 4,
    height: 30,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.55)",
  },
});
