import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "./ui/Text";
import Animated, { FadeInRight } from "react-native-reanimated";
import { fonts } from "../constants/fonts";
import { radii } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { haptics } from "../lib/haptics";
import { getCachedCollection } from "../services/collectionCache";
import { IndexedEntry, loadCatalog } from "../services/catalogCache";
import { BottleCard } from "./liveliness/BottleCard";
import { SkeletonBlock } from "./SkeletonBlock";

const COUNT = 8;

// Random bottles from the catalog, different every time the screen opens,
// with a Shuffle button for another handful. Uses the catalog already on
// the device, so it's instant and costs no extra reads.
//
// `target` decides what a tap does: "add" opens the add-and-confirm
// screen (add flows), "view" opens the fragrance page (browsing).
export function RandomPicks({
  title = "Try something new",
  target = "add",
  gutter = 20,
}: {
  title?: string;
  target?: "add" | "view";
  gutter?: number;
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - gutter) / 3.4);
  const [catalog, setCatalog] = useState<IndexedEntry[] | null>(null);
  const [picks, setPicks] = useState<IndexedEntry[] | null>(null);
  // Bumped on every shuffle so the tiles animate in again.
  const [round, setRound] = useState(0);

  const draw = useCallback((source: IndexedEntry[]) => {
    const owned = new Set(
      (getCachedCollection()?.fragrances ?? []).map(
        (f) => (f as { catalogFragranceId?: string }).catalogFragranceId,
      ),
    );
    // Bottles with accords get a proper aura and tint, so prefer those.
    const pool = source.filter((f) => f.accords.length > 0 && !owned.has(f.id));
    const chosen = new Map<string, IndexedEntry>();
    for (let tries = 0; chosen.size < COUNT && tries < COUNT * 20 && pool.length > 0; tries++) {
      const f = pool[Math.floor(Math.random() * pool.length)];
      chosen.set(f.id, f);
    }
    setPicks([...chosen.values()]);
    setRound((r) => r + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadCatalog()
      .then((entries) => {
        if (cancelled) return;
        setCatalog(entries);
        draw(entries);
      })
      .catch((error) => {
        console.error("Error loading catalog for picks:", error);
        if (!cancelled) setPicks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [draw]);

  if (picks && picks.length === 0) return null;

  const open = (id: string) =>
    target === "add"
      ? router.push({ pathname: "/add-from-catalog", params: { id } })
      : router.push(`/fragrance/${id}`);

  return (
    <View>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Pressable
          onPress={() => {
            if (!catalog) return;
            haptics.select();
            draw(catalog);
          }}
          disabled={!catalog}
          hitSlop={8}
          style={({ pressed }) => [
            styles.shuffle,
            { borderColor: colors.border, backgroundColor: colors.card },
            pressed && { transform: [{ scale: 0.95 }] },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Shuffle suggestions"
        >
          <Ionicons name="shuffle" size={16} color={colors.accentText} />
          <Text style={[styles.shuffleText, { color: colors.accentText }]}>Shuffle</Text>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -gutter }}
        contentContainerStyle={[styles.row, { paddingHorizontal: gutter }]}
      >
        {picks === null
          ? [0, 1, 2, 3].map((i) => (
              <View key={i} style={{ width: tile, gap: 6 }}>
                <SkeletonBlock width={tile} height={tile} borderRadius={radii.xl} colors={colors} />
                <SkeletonBlock width={tile * 0.7} height={10} colors={colors} style={styles.center} />
              </View>
            ))
          : picks.map((f, i) => (
              <Animated.View
                key={`${round}-${f.id}`}
                entering={FadeInRight.delay(i * 35).duration(240)}
              >
                <BottleCard
                  type="grid"
                  fragrance={{ id: f.id, name: f.name, brand: f.brand, accords: f.accords }}
                  size={tile}
                  subtitle={f.accords[0] ? capitalize(f.accords[0]) : null}
                  onPress={() => open(f.id)}
                />
              </Animated.View>
            ))}
      </ScrollView>
    </View>
  );
}

function capitalize(word: string) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  title: { fontFamily: fonts.semiBold, fontSize: 17 },
  shuffle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  shuffleText: { fontSize: 13, fontWeight: "600" },
  row: { gap: 10 },
  center: { alignSelf: "center" },
});
