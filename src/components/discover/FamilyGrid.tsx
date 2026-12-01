import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "../ui/Text";
import Animated, { FadeInDown } from "react-native-reanimated";
import { ACCORD_FAMILIES } from "../../constants/accords";
import { radii } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";
import { familyIndex } from "../../lib/catalogFamilies";
import { IndexedEntry } from "../../services/catalogCache";
import { Aura } from "../liveliness/Aura";

const GAP = 10;
const CARD_H = 84;

// "Explore by scent family": a card per family in its own accord colour,
// with how many catalog bottles lean that way. Opens /family/[key].
export function FamilyGrid({ catalog }: { catalog: IndexedEntry[] }) {
  const router = useRouter();
  const { colors } = useTheme();
  const index = useMemo(() => familyIndex(catalog), [catalog]);
  // Measured rather than taken from the window, so two cards always fit a
  // row (a web scrollbar, say, makes the space narrower than the window).
  const [gridW, setGridW] = useState(0);
  const cardW = Math.floor((gridW - GAP) / 2);

  const families = ACCORD_FAMILIES.filter((f) => (index.get(f.key)?.length ?? 0) > 0);
  if (families.length === 0) return null;

  return (
    <View style={styles.grid} onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
      {cardW > 0 && families.map((f, i) => {
        const count = index.get(f.key)?.length ?? 0;
        return (
          <Animated.View key={f.key} entering={FadeInDown.delay(Math.min(i, 10) * 35).duration(260)}>
            <Pressable
              onPress={() => router.push({ pathname: "/family/[key]", params: { key: f.key } })}
              style={({ pressed }) => [
                styles.card,
                { width: cardW, borderColor: colors.border, transform: [{ scale: pressed ? 0.97 : 1 }] },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${f.label}, ${count} fragrances`}
            >
              <Aura families={[f.key]} width={cardW} height={CARD_H} opacity={0.9} />
              <View style={[StyleSheet.absoluteFill, styles.label]}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                  {f.label}
                </Text>
                <Text style={[styles.count, { color: colors.secondaryText }]}>
                  {count.toLocaleString()} bottles
                </Text>
              </View>
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  card: {
    height: CARD_H,
    borderRadius: radii.lg,
    borderCurve: "continuous",
    borderWidth: 1,
    overflow: "hidden",
  },
  label: { justifyContent: "flex-end", padding: 12 },
  name: { fontSize: 15, fontWeight: "700" },
  count: { fontSize: 12, marginTop: 1 },
});
