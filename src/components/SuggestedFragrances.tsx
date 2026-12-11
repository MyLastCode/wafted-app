import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "./ui/Text";
import Animated, { FadeInRight } from "react-native-reanimated";
import { AccordFamily } from "../constants/accords";
import { fonts } from "../constants/fonts";
import { radii } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import {
  buildTasteProfile,
  recommendFragrances,
  RecommendedFragrance,
} from "../lib/recommendations";
import { fetchCollection, getCachedCollection } from "../services/collectionCache";
import { BottleCard } from "./liveliness/BottleCard";
import { SkeletonBlock } from "./SkeletonBlock";

const COUNT = 8;

// "Similar to your shelf": catalog fragrances that share accords and notes
// with what the user already owns. Tapping one opens the add-and-confirm
// screen. Renders nothing when there's nothing to suggest (e.g. an empty
// collection), so it can sit at the top of any add flow.
//
// `seedFamilies` adds scent families the user says they like, so someone
// with an empty collection (the welcome checklist) still gets picks.
export function SuggestedFragrances({
  title = "Similar to your shelf",
  // The screen's horizontal padding, so the row can run edge to edge.
  gutter = 20,
  seedFamilies = [],
}: {
  title?: string;
  gutter?: number;
  seedFamilies?: AccordFamily[];
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  // Results tagged with the seeds they were made for, so changing the
  // seeds shows the loading tiles until the new picks arrive.
  const [result, setResult] = useState<{ key: string; items: RecommendedFragrance[] } | null>(
    null,
  );
  // Same tile as Discover: three and a bit visible so the row reads as swipeable.
  const tile = Math.floor((width - gutter) / 3.4);

  const seedKey = seedFamilies.join(",");
  const items = result?.key === seedKey ? result.items : null;

  useEffect(() => {
    let cancelled = false;
    const setItems = (list: RecommendedFragrance[]) => {
      if (!cancelled) setResult({ key: seedKey, items: list });
    };
    (async () => {
      try {
        const data = getCachedCollection() ?? (await fetchCollection());
        const owned = data?.fragrances ?? [];
        // "fresh-aquatic" → accords "fresh" and "aquatic", the words the
        // catalog uses.
        const seeds = seedKey ? seedKey.split(",").map((f) => ({ accords: f.split("-") })) : [];
        if (owned.length === 0 && seeds.length === 0) {
          setItems([]);
          return;
        }
        const profile = buildTasteProfile([...owned, ...seeds, ...seeds]);
        const recs = await recommendFragrances(profile, owned, COUNT);
        setItems(recs);
      } catch (error) {
        console.error("Error loading add suggestions:", error);
        setItems([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [seedKey]);

  if (items && items.length === 0) return null;

  return (
    <View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -gutter }}
        contentContainerStyle={[styles.row, { paddingHorizontal: gutter }]}
      >
        {items === null
          ? [0, 1, 2, 3].map((i) => (
              <View key={i} style={{ width: tile, gap: 6 }}>
                <SkeletonBlock width={tile} height={tile} borderRadius={radii.xl} colors={colors} />
                <SkeletonBlock width={tile * 0.7} height={10} colors={colors} style={styles.center} />
              </View>
            ))
          : items.map((f, i) => (
              <Animated.View key={f.id} entering={FadeInRight.delay(i * 40).duration(260)}>
                <BottleCard
                  type="grid"
                  fragrance={f}
                  size={tile}
                  subtitle={f.reason ? `You like ${f.reason}` : null}
                  onPress={() =>
                    router.push({ pathname: "/add-from-catalog", params: { id: f.id } })
                  }
                />
              </Animated.View>
            ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.semiBold, fontSize: 17, marginBottom: 12 },
  row: { gap: 10 },
  center: { alignSelf: "center" },
});
