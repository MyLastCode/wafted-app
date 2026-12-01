import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../components/ui/Text";
import FragranceImage from "../components/FragranceImage";
import Button from "../components/ui/Button";
import TextField from "../components/ui/TextField";
import { fonts } from "../constants/fonts";
import { ThemeColors } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { shareStory, STORY_NOTE_MAX } from "../lib/stories";
import {
  fetchCollection,
  Fragrance,
  getCachedCollection,
} from "../services/collectionCache";

const COLUMNS = 3;
const GAP = 10;
const TILE = (Dimensions.get("window").width - 40 - GAP * (COLUMNS - 1)) / COLUMNS;

// "What are you wearing today?" Pick a bottle from your collection, add an
// optional note, and it shows as your story at the top of the Feed for 24h.
export default function ShareStoryScreen() {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const cached = getCachedCollection();
  const [fragrances, setFragrances] = useState<Fragrance[]>(
    cached?.fragrances ?? [],
  );
  const [loading, setLoading] = useState(!cached);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchCollection()
      .then((data) => {
        if (!cancelled && data) setFragrances(data.fragrances);
      })
      .catch((error) => console.error("Error loading collection:", error))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = fragrances.find((f) => f.id === selectedId) ?? null;

  const handleShare = async () => {
    if (!selected) return;
    setSharing(true);
    try {
      await shareStory({ ...selected, note });
      router.back();
    } catch (error) {
      console.error("Error sharing story:", error);
      Alert.alert("Couldn't share", "Please try again.");
      setSharing(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (fragrances.length === 0) {
    return (
      <View style={styles.centered}>
        <Ionicons name="flask-outline" size={40} color={colors.accent} />
        <Text style={styles.emptyTitle}>Your collection is empty</Text>
        <Text style={styles.emptyText}>
          Add a fragrance first, then share what you&apos;re wearing.
        </Text>
        <Button
          title="Add a fragrance"
          onPress={() => router.replace("/add-fragrance")}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={90}
    >
      <FlatList
        data={fragrances}
        keyExtractor={(item) => item.id}
        numColumns={COLUMNS}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <Text style={styles.heading}>What are you wearing today?</Text>
        }
        renderItem={({ item }) => {
          const isSelected = item.id === selectedId;
          return (
            <Pressable
              style={styles.tile}
              onPress={() => setSelectedId(isSelected ? null : item.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={item.name}
            >
              <View
                style={[
                  styles.imageWrap,
                  isSelected && { borderColor: colors.accent, borderWidth: 3 },
                ]}
              >
                <FragranceImage
                  uri={item.photoURL}
                  name={item.name}
                  brand={item.brand}
                  style={styles.image}
                />
                {isSelected ? (
                  <View style={styles.check}>
                    <Ionicons name="checkmark" size={14} color={colors.onAccent} />
                  </View>
                ) : null}
              </View>
              <Text style={styles.name} numberOfLines={1}>
                {item.name}
              </Text>
            </Pressable>
          );
        }}
      />

      <View style={styles.footer}>
        <TextField
          placeholder="Add a note (optional)"
          value={note}
          onChangeText={setNote}
          maxLength={STORY_NOTE_MAX}
        />
        <Button
          title={selected ? `Share ${selected.name}` : "Pick a fragrance"}
          onPress={handleShare}
          loading={sharing}
          disabled={!selected || sharing}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
      padding: 32,
      backgroundColor: colors.background,
    },
    listContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16, gap: GAP },
    heading: {
      fontFamily: fonts.semiBold,
      fontSize: 20,
      color: colors.text,
      marginBottom: 6,
    },
    tile: { width: TILE },
    imageWrap: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden",
    },
    image: { width: "100%", aspectRatio: 1 },
    check: {
      position: "absolute",
      top: 6,
      right: 6,
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    name: {
      fontSize: 12,
      color: colors.text,
      marginTop: 6,
      textAlign: "center",
    },
    footer: {
      gap: 10,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 28,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      backgroundColor: colors.card,
    },
    emptyTitle: { fontSize: 18, fontWeight: "700", color: colors.text },
    emptyText: {
      fontSize: 14,
      color: colors.secondaryText,
      textAlign: "center",
      marginBottom: 8,
    },
  });
}
