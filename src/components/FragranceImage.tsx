import { Image as ExpoImage } from "expo-image";
import { Image, ImageStyle, StyleProp } from "react-native";
import { brand as palette } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { bottleArtFor } from "../lib/bottleArt";
import RemoteImage from "./RemoteImage";

// Dark bottle on white (light mode), light bottle on black (dark mode).
const BOTTLE_LIGHT = require("../../assets/images/default-bottle-light.png");
const BOTTLE_DARK = require("../../assets/images/default-bottle-dark.png");

type Props = {
  uri?: string | null;
  // Used to find a hand-drawn bottle when there's no photo.
  name?: string | null;
  brand?: string | null;
  style?: StyleProp<ImageStyle>;
};

// What a fragrance looks like anywhere in the app, in order of preference:
// 1. a real photo, 2. a hand-drawn bottle, 3. the generic bottle.
export default function FragranceImage({ uri, name, brand, style }: Props) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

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

  return (
    <Image
      source={isDark ? BOTTLE_DARK : BOTTLE_LIGHT}
      style={[style, { backgroundColor: isDark ? "#000000" : "#ffffff" }]}
      resizeMode="contain"
    />
  );
}
