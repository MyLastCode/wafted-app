import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { AccordFamily } from "../constants/accords";
import { fonts } from "../constants/fonts";
import { brand } from "../constants/theme";
import { ThemeOverride } from "../context/ThemeContext";
import { accordProfile } from "../lib/accordProfile";
import { wrapUpYear } from "../lib/yearInScent";
import { TrailMark } from "./brand/TrailMark";
import { PressableScale } from "./PressableScale";
import { BreathingAura } from "./stories/BreathingAura";
import { Text } from "./ui/Text";

// "Your 2026 in scent is ready": on your own Collection in December (and
// in January, for the year just gone). Opens Year in Scent.
export function YearInScentBanner({
  fragrances,
}: {
  fragrances: { accords?: string[]; notes?: string }[];
}) {
  const reduceMotion = useReducedMotion();
  const year = wrapUpYear();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  // The shelf's strongest families colour the card.
  const families = useMemo(() => {
    const scores = new Map<AccordFamily, number>();
    for (const f of fragrances) {
      for (const s of accordProfile({ accords: f.accords, notes: f.notes }, 3)) {
        scores.set(s.family, (scores.get(s.family) ?? 0) + s.percent);
      }
    }
    return [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f]) => f);
  }, [fragrances]);

  if (year === null) return null;

  return (
    <Animated.View entering={reduceMotion ? undefined : FadeInDown.delay(150).duration(320)}>
      <PressableScale
        onPress={() => router.push("/year-in-scent")}
        accessibilityRole="button"
        accessibilityLabel={`Open your ${year} Year in Scent`}
      >
        <View
          style={styles.card}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            if (!size || size.width !== width || size.height !== height) setSize({ width, height });
          }}
        >
          {size ? (
            <ThemeOverride theme="dark">
              <BreathingAura
                families={families.length ? families : ["fresh-aquatic", "green-aromatic"]}
                width={size.width}
                height={size.height}
                surface={brand.black}
                opacity={0.9}
              />
            </ThemeOverride>
          ) : null}
          <View style={styles.scrim} />
          <View style={styles.row}>
            <View style={styles.text}>
              <Text style={styles.eyebrow}>YEAR IN SCENT</Text>
              <Text style={styles.title}>Your {year} is ready</Text>
              <Text style={styles.sub}>Your bottles, wears and spritzes, as a story.</Text>
            </View>
            <TrailMark size={40} color={brand.white} />
            <Ionicons name="chevron-forward" size={20} color={brand.white} />
          </View>
        </View>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 18,
    borderRadius: 18,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: brand.black,
    minHeight: 96,
  },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.35)" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 18 },
  text: { flex: 1, gap: 2 },
  eyebrow: { color: brand.mist, fontFamily: fonts.semiBold, fontSize: 11, letterSpacing: 1.6 },
  title: { color: brand.white, fontFamily: fonts.semiBold, fontSize: 20, letterSpacing: -0.4 },
  sub: { color: brand.textMuted, fontSize: 13 },
});
