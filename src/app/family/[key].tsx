import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, View } from "react-native";
import { Text } from "../../components/ui/Text";
import { BottleCard } from "../../components/liveliness/BottleCard";
import { ACCORD_FAMILIES, AccordFamily } from "../../constants/accords";
import { useTheme } from "../../context/ThemeContext";
import { familyIndex } from "../../lib/catalogFamilies";
import { IndexedEntry, loadCatalog } from "../../services/catalogCache";

const COLUMNS = 3;
const GAP = 10;

// Every catalog bottle in one scent family, strongest match first.
// Opened from "Explore by scent family" on Discover.
export default function FamilyScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  // The usable width, measured from the list header so three tiles always
  // fit a row (a web scrollbar, say, makes it narrower than the window).
  const [contentW, setContentW] = useState(0);
  const family = ACCORD_FAMILIES.find((f) => f.key === key);
  const [catalog, setCatalog] = useState<IndexedEntry[] | null>(null);
  const size = Math.floor((contentW - GAP * (COLUMNS - 1)) / COLUMNS);

  useEffect(() => {
    let cancelled = false;
    loadCatalog()
      .then((c) => !cancelled && setCatalog(c))
      .catch((e) => {
        console.error("Error loading catalog:", e);
        if (!cancelled) setCatalog([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const matches = useMemo(
    () => (catalog && family ? (familyIndex(catalog).get(family.key as AccordFamily) ?? []) : []),
    [catalog, family],
  );

  return (
    <>
      <Stack.Screen options={{ title: family?.label ?? "Scent family" }} />
      {catalog === null ? (
        <View style={[styles.centered, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <FlatList
          style={{ flex: 1, backgroundColor: colors.background }}
          contentContainerStyle={styles.list}
          data={size > 0 ? matches : []}
          keyExtractor={(m) => m.entry.id}
          numColumns={COLUMNS}
          columnWrapperStyle={{ gap: GAP }}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          ListHeaderComponent={
            <Text
              style={[styles.intro, { color: colors.secondaryText }]}
              onLayout={(e) => setContentW(e.nativeEvent.layout.width)}
            >
              {matches.length.toLocaleString()} bottles where {family?.label ?? "this family"} leads or
              shares the lead. Strongest first.
            </Text>
          }
          ListEmptyComponent={
            <Text style={[styles.intro, { color: colors.secondaryText }]}>
              Nothing here yet.
            </Text>
          }
          renderItem={({ item }) => (
            <View style={{ width: size, marginBottom: 14 }}>
              <BottleCard
                type="grid"
                fragrance={{
                  id: item.entry.id,
                  name: item.entry.name,
                  brand: item.entry.brand,
                  accords: item.entry.accords,
                }}
                size={size}
                subtitle={`${item.percent}% ${family?.short ?? ""}`}
                onPress={() => router.push(`/fragrance/${item.entry.id}`)}
              />
            </View>
          )}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 20 },
  intro: { fontSize: 14, lineHeight: 20, marginBottom: 16 },
});
