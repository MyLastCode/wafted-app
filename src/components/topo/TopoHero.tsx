import { useIsFocused } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { FadeInDown, FadeOutUp, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "../../constants/fonts";
import { brand } from "../../constants/theme";
import { Logo } from "../brand/Logo";
import { TrailMark } from "../brand/TrailMark";
import { AnimatedText } from "../ui/Text";
import { THERMAL } from "./thermal";
import { TopoBackground } from "./TopoBackground";

const PHRASE_MS = 4200;

// The black auth hero (Login, Sign Up, onboarding): a slowly breathing
// thermal gradient with contour lines, the lockup top-left, a large trail
// graphic top-right (where the heat is) and the headline at the bottom.
// The eye goes logo → headline → form.
//
// Layers, bottom to top: base wash → topo lines + glows → static scrim to
// black over the bottom 40% → text. The scrim keeps the white headline at
// ≥ 4.5:1 on every frame of the animation. The band is black in both themes.
export function TopoHero({
  phrases,
  height,
  trailSize = 148,
  intensity = 1,
  animated = true,
}: {
  phrases: string[];
  // Defaults to ~45% of the screen.
  height?: number;
  trailSize?: number;
  // 0–1: how strong the thermal glows are.
  intensity?: number;
  animated?: boolean;
}) {
  const { width, height: screenH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const [index, setIndex] = useState(0);
  const heroH = height ?? Math.max(320, Math.round(screenH * 0.45));
  const rotates = phrases.length > 1 && !reduceMotion && focused;

  useEffect(() => {
    if (!rotates) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % phrases.length), PHRASE_MS);
    return () => clearInterval(id);
  }, [rotates, phrases.length]);

  const phrase = phrases[rotates ? index : 0];
  const compact = heroH < 280;

  return (
    <LinearGradient
      colors={[...THERMAL.base]}
      // Cool bottom-left (behind the headline), warm top-right (behind the trails).
      start={{ x: 0, y: 1 }}
      end={{ x: 1, y: 0 }}
      style={[styles.hero, { height: heroH }]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <TopoBackground
          width={width}
          height={heroH}
          intensity={intensity}
          paused={!animated || !focused}
        />
      </View>

      <View
        style={[styles.trail, { top: insets.top + (compact ? 8 : 20) }]}
        pointerEvents="none"
      >
        <TrailMark size={compact ? trailSize * 0.62 : trailSize} color={brand.mist} opacity={0.9} />
      </View>

      <LinearGradient
        colors={["rgba(0,0,0,0)", brand.black]}
        style={styles.scrim}
        pointerEvents="none"
      />

      <Logo
        variant="lockup"
        size={28}
        style={[styles.lockup, { top: insets.top + (compact ? 14 : 24) }]}
      />

      {/* Fixed height so rotating phrases don't make the screen jump. */}
      <View
        style={[styles.phraseBox, { height: compact ? 48 : 92 }]}
        accessible
        accessibilityRole="header"
        accessibilityLabel={phrase.replace("\n", " ")}
      >
        <AnimatedText
          key={phrase}
          entering={reduceMotion ? undefined : FadeInDown.duration(420)}
          exiting={reduceMotion ? undefined : FadeOutUp.duration(300)}
          style={styles.phrase}
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {phrase}
        </AnimatedText>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  hero: { padding: 24, justifyContent: "flex-end", overflow: "hidden", backgroundColor: brand.black },
  trail: { position: "absolute", right: 12 },
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: "40%" },
  lockup: { position: "absolute", left: 24 },
  phraseBox: { justifyContent: "flex-end" },
  phrase: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    color: brand.white,
    fontFamily: fonts.semiBold,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.68,
  },
});
