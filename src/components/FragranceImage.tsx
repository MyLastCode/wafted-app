import { Image as ExpoImage } from "expo-image";
import { useState } from "react";
import { ImageStyle, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { brand as palette } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { auraFamilies } from "../lib/accordProfile";
import { bottleArtFor } from "../lib/bottleArt";
import { Aura } from "./liveliness/Aura";
import { BottleSilhouette } from "./liveliness/BottleSilhouette";
import RemoteImage from "./RemoteImage";

type Props = {
  uri?: string | null;
  // Used to find a hand-drawn bottle when there's no photo.
  name?: string | null;
  brand?: string | null;
  // Colour the fallback aura, when known.
  accords?: string[] | null;
  notes?: string | null;
  style?: StyleProp<ImageStyle>;
};

// What a fragrance looks like anywhere in the app, in order of preference:
// 1. a real photo, 2. a hand-drawn bottle, 3. the v3 bottle silhouette
// standing in the fragrance's aura.
export default function FragranceImage({ uri, name, brand, accords, notes, style }: Props) {
  const { theme, colors } = useTheme();
  const isDark = theme === "dark";
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);

  if (uri) {
    return <RemoteImage uri={uri} style={style} accessibilityLabel={name ?? undefined} />;
  }

  const art = bottleArtFor(brand, name);
  if (art) {
    // expo-image can draw SVG files; react-native's Image can't.
    return (
      <ExpoImage
        source={art}
        // expo-image's style type is stricter than Image's; same shape here.
        style={[style as object, { backgroundColor: isDark ? palette.graphite : palette.white }]}
        contentFit="contain"
        accessibilityLabel={name ?? undefined}
      />
    );
  }

  const families = auraFamilies({ accords, notes });
  // The aura canvas needs real numbers, so measure the box first.
  return (
    <View
      style={[style as StyleProp<ViewStyle>, styles.fallback, { backgroundColor: colors.card }]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (!box || box.width !== width || box.height !== height) setBox({ width, height });
      }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={name ?? undefined}
    >
      {box ? (
        <>
          <Aura families={families} width={box.width} height={box.height} />
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <BottleSilhouette
              liquidFamily={families[0] ?? null}
              scale={(Math.min(box.width, box.height) * 0.6) / 64}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { overflow: "hidden" },
  center: { alignItems: "center", justifyContent: "center" },
});
