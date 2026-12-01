import { Image as ExpoImage } from "expo-image";
import { StyleSheet, View } from "react-native";
import { AccordFamily } from "../../constants/accords";
import { brand } from "../../constants/theme";
import { bottleArtFor } from "../../lib/bottleArt";
import { Aura } from "../liveliness/Aura";
import { BottleSilhouette } from "../liveliness/BottleSilhouette";
import RemoteImage from "../RemoteImage";

// The picture in a "Wearing today" story, best first:
// 1. the photo the wearer took today, or the bottle's own photo
// 2. the hand-drawn bottle for that house/name
// 3. the bottle silhouette standing in the fragrance's aura (v3 default)
// Stories are always shown on a dark stage, so this never follows the app theme.
export function StoryVisual({
  photoURL,
  name,
  house,
  families,
  size,
  radius = 24,
}: {
  photoURL: string | null;
  name: string;
  house: string;
  families: AccordFamily[];
  size: number;
  radius?: number;
}) {
  const frame = { width: size, height: size, borderRadius: radius };

  if (photoURL) {
    return (
      <View style={[styles.frame, frame]}>
        <RemoteImage uri={photoURL} style={{ width: size, height: size }} accessibilityLabel={name} />
      </View>
    );
  }

  const art = bottleArtFor(house, name);
  return (
    <View style={[styles.frame, frame]} accessible accessibilityRole="image" accessibilityLabel={name}>
      <Aura families={families} width={size} height={size} surface={brand.graphite} />
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        {art ? (
          <ExpoImage source={art} style={{ width: size * 0.7, height: size * 0.7 }} contentFit="contain" />
        ) : (
          <BottleSilhouette liquidFamily={families[0] ?? null} scale={(size * 0.6) / 64} tone="dark" />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: "hidden", borderCurve: "continuous", backgroundColor: brand.graphite },
  center: { alignItems: "center", justifyContent: "center" },
});
