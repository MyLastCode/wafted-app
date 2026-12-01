import { useRouter } from "expo-router";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text, TextInput } from "../components/ui/Text";
import FragranceImage from "../components/FragranceImage";
import { RandomPicks } from "../components/RandomPicks";
import { SuggestedFragrances } from "../components/SuggestedFragrances";
import { ThemeColors } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import {
  IndexedEntry,
  loadCatalog,
  searchCatalog,
} from "../services/catalogCache";

type CatalogFragrance = IndexedEntry;

// How many matching results to render at once. The full catalog is still
// searched; this just keeps the list snappy for broad searches.
const MAX_RESULTS_SHOWN = 50;

export default function CatalogSearchScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<CatalogFragrance[]>([]);
  const [searchText, setSearchText] = useState("");
  // useDeferredValue lets the text box update immediately while the
  // (heavier) search catches up a moment later, so typing never lags.
  const deferredSearch = useDeferredValue(searchText);

  const { colors } = useTheme();
  const styles = createStyles(colors);

  useEffect(() => {
    let cancelled = false;
    // Instant after the first time: the catalog is kept on the device.
    // If a weekly background refresh finishes while we're open, use it.
    loadCatalog((fresh) => {
      if (!cancelled) setCatalog(fresh);
    })
      .then((items) => {
        if (!cancelled) setCatalog(items);
      })
      .catch((err) => {
        console.error("Error loading catalog:", err);
        if (!cancelled) {
          setError("Couldn't load the fragrance catalog. Check your connection and try again.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredResults = useMemo(
    () => searchCatalog(catalog, deferredSearch, MAX_RESULTS_SHOWN),
    [deferredSearch, catalog],
  );

  // Rather than saving immediately, hand off to a confirm screen so the user
  // can attach their own photo(s) before it lands in their collection.
  const handleSelect = (item: CatalogFragrance) => {
    router.push({ pathname: "/add-from-catalog", params: { id: item.id } });
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.loadingText}>Loading fragrance catalog…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.searchInput}
        value={searchText}
        onChangeText={setSearchText}
        placeholder="Search by name, brand, or note (e.g. Sauvage, Dior, vanilla)"
        placeholderTextColor={colors.tertiaryText}
        autoCapitalize="none"
        autoCorrect={false}
      />

      {searchText.trim().length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.hint}>
            Start typing to search {catalog.length.toLocaleString()} fragrances.
          </Text>
          <SuggestedFragrances title="Or start with these" />
          <RandomPicks />
        </View>
      ) : filteredResults.length === 0 && deferredSearch === searchText ? (
        <Text style={styles.hint}>
          No matches. Try a different name, brand, or note — or add it manually
          instead.
        </Text>
      ) : (
        <FlatList
          data={filteredResults}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.resultRow}
              onPress={() => handleSelect(item)}
            >
              <FragranceImage
                name={item.name}
                brand={item.brand}
                accords={item.accords}
                style={styles.thumb}
              />
              <View style={styles.resultText}>
                <Text style={styles.resultName}>{item.name}</Text>
                <Text style={styles.resultBrand}>
                  {item.brand}
                  {item.year ? ` · ${item.year}` : ""}
                </Text>
                {item.accords.length > 0 && (
                  <Text style={styles.resultAccords} numberOfLines={1}>
                    {item.accords.slice(0, 4).join(", ")}
                  </Text>
                )}
              </View>
              <Text style={styles.addLabel}>Add</Text>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, padding: 20, backgroundColor: colors.background },
    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: 20,
      backgroundColor: colors.background,
    },
    loadingText: { marginTop: 12, color: colors.secondaryText },
    errorText: { color: colors.error, textAlign: "center" },
    searchInput: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      padding: 10,
      fontSize: 16,
      marginBottom: 12,
      color: colors.text,
      backgroundColor: colors.inputBackground,
    },
    hint: { color: colors.tertiaryText, marginTop: 8 },
    emptyState: { gap: 24 },
    thumb: { width: 44, height: 44, borderRadius: 10, marginRight: 12 },
    resultRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    resultText: { flex: 1, paddingRight: 12 },
    resultName: { fontSize: 16, fontWeight: "600", color: colors.text },
    resultBrand: {
      fontSize: 14,
      color: colors.secondaryText,
      marginTop: 2,
    },
    resultAccords: {
      fontSize: 12,
      color: colors.tertiaryText,
      marginTop: 4,
    },
    addLabel: { color: colors.accentText, fontWeight: "600" },
  });
}
