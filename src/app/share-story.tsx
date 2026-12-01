import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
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
import { StoryVisual } from "../components/stories/StoryVisual";
import Button from "../components/ui/Button";
import TextField from "../components/ui/TextField";
import { fonts } from "../constants/fonts";
import { ThemeColors } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { auraFamilies } from "../lib/accordProfile";
import { uploadImage } from "../lib/cloudinary";
import { haptics } from "../lib/haptics";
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
  // Today's own photo (uploaded), or null to use the bottle.
  const [customPhotoURL, setCustomPhotoURL] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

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
      await shareStory({ ...selected, note, customPhotoURL });
      router.back();
    } catch (error) {
      console.error("Error sharing story:", error);
      Alert.alert("Couldn't share", "Please try again.");
      setSharing(false);
    }
  };

  // Take a photo or pick one: it's uploaded right away so sharing is quick.
  const addPhoto = async (source: "camera" | "library") => {
    const permission =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Permission needed",
        source === "camera"
          ? "Allow camera access to take today's photo."
          : "Allow photo access to pick today's photo.",
      );
      return;
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    };
    const result =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled) return;
    setUploading(true);
    try {
      setCustomPhotoURL(await uploadImage(result.assets[0].uri, "story.jpg"));
      haptics.select();
    } catch (error) {
      Alert.alert("Upload failed", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setUploading(false);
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
                  accords={item.accords}
                  notes={item.notes}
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
        {selected ? (
          <View style={styles.pictureRow}>
            <View>
              <StoryVisual
                photoURL={customPhotoURL ?? selected.photoURL ?? null}
                name={selected.name}
                house={selected.brand}
                families={auraFamilies(selected)}
                size={76}
                radius={14}
              />
              {uploading ? (
                <View style={styles.uploading}>
                  <ActivityIndicator color={colors.onAccent} />
                </View>
              ) : null}
            </View>
            <View style={styles.pictureOptions}>
              <Text style={styles.pictureLabel}>Today&apos;s picture</Text>
              <View style={styles.optionRow}>
                <PictureOption
                  icon="flask-outline"
                  label="Bottle"
                  selected={!customPhotoURL}
                  onPress={() => setCustomPhotoURL(null)}
                  colors={colors}
                />
                {Platform.OS !== "web" ? (
                  <PictureOption
                    icon="camera-outline"
                    label="Camera"
                    selected={false}
                    onPress={() => addPhoto("camera")}
                    colors={colors}
                  />
                ) : null}
                <PictureOption
                  icon="image-outline"
                  label={customPhotoURL ? "Change" : "Photo"}
                  selected={!!customPhotoURL}
                  onPress={() => addPhoto("library")}
                  colors={colors}
                />
              </View>
            </View>
          </View>
        ) : null}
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
          disabled={!selected || sharing || uploading}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

function PictureOption({
  icon,
  label,
  selected,
  onPress,
  colors,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  selected: boolean;
  onPress: () => void;
  colors: ThemeColors;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        optionStyles.option,
        selected
          ? { backgroundColor: colors.accentBackground, borderColor: colors.accent }
          : { borderColor: colors.border },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label === "Bottle" ? "Use the bottle picture" : label === "Camera" ? "Take a photo" : "Choose a photo"}
    >
      <Ionicons name={icon} size={16} color={selected ? colors.accentText : colors.text} />
      <Text style={[optionStyles.label, { color: selected ? colors.accentText : colors.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const optionStyles = StyleSheet.create({
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1,
  },
  label: { fontSize: 13, fontWeight: "500" },
});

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
    pictureRow: { flexDirection: "row", alignItems: "center", gap: 14 },
    uploading: {
      ...StyleSheet.absoluteFill,
      borderRadius: 14,
      backgroundColor: "rgba(0,0,0,0.45)",
      alignItems: "center",
      justifyContent: "center",
    },
    pictureOptions: { flex: 1, gap: 8 },
    pictureLabel: { fontSize: 13, fontWeight: "500", color: colors.secondaryText },
    optionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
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
