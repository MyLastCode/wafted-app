import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "../ui/Text";
import Animated, { FadeInDown, FadeOutUp, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "../../constants/fonts";
import { THERMAL } from "./thermal";
import { TopoBackground } from "./TopoBackground";

const PHRASE_MS = 4200;

// The sign-in / sign-up header: a thermal mint gradient with slowly moving
// contour lines, the brand label on top and a big hero phrase. With more
// than one phrase it rotates through them (not under Reduce Motion).
export function TopoHero({
  phrases,
  height = 340,
  label = "SCENTED ROOTS",
}: {
  phrases: string[];
  height?: number;
  label?: string;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const rotates = phrases.length > 1 && !reduceMotion;

  useEffect(() => {
    if (!rotates) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % phrases.length), PHRASE_MS);
    return () => clearInterval(id);
  }, [rotates, phrases.length]);

  const phrase = phrases[rotates ? index : 0];

  return (
    <LinearGradient
      colors={[...THERMAL.base]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.hero, { height }]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <TopoBackground width={width} height={height} />
      </View>

      <Text style={[styles.label, { top: insets.top + 24 }]}>{label}</Text>

      {/* Fixed height so rotating phrases don't make the screen jump. */}
      <View
        style={styles.phraseBox}
        accessible
        accessibilityRole="header"
        accessibilityLabel={phrases[0]}
      >
        <Animated.Text
          key={phrase}
          entering={FadeInDown.duration(420)}
          exiting={FadeOutUp.duration(300)}
          style={styles.phrase}
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {phrase}
        </Animated.Text>
      </View>
    </LinearGradient>
  );
}

const WHITE = "#FFFFFF";

const styles = StyleSheet.create({
  hero: { padding: 24, justifyContent: "flex-end", overflow: "hidden" },
  label: {
    position: "absolute",
    left: 24,
    color: WHITE,
    opacity: 0.85,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 2.2,
  },
  phraseBox: { height: 92, justifyContent: "flex-end" },
  phrase: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    color: WHITE,
    fontFamily: fonts.semiBold,
    fontSize: 36,
    lineHeight: 44,
  },
});
