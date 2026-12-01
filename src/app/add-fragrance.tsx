import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { addDoc, collection } from "firebase/firestore";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../components/ui/Text";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { auth, db } from "../../firebaseConfig";
import Button from "../components/ui/Button";
import TextField from "../components/ui/TextField";
import { RandomPicks } from "../components/RandomPicks";
import { SuggestedFragrances } from "../components/SuggestedFragrances";
import { Aura } from "../components/liveliness/Aura";
import { BottleSilhouette } from "../components/liveliness/BottleSilhouette";
import { accordColor, accordLabel } from "../constants/accords";
import { radii } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { useAddReward } from "../components/liveliness/AddReward";
import { auraFamilies } from "../lib/accordProfile";
import { haptics } from "../lib/haptics";
import { getMyPrivacy } from "../lib/privacy";
import { uploadImage } from "../lib/cloudinary";
import { getCachedCollection } from "../services/collectionCache";

export default function AddFragranceScreen() {
  const router = useRouter();
  const { colors, theme } = useTheme();

  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [notes, setNotes] = useState("");
  const [photoURL, setPhotoURL] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const celebrate = useAddReward();
  const [nameError, setNameError] = useState<string | null>(null);
  // Live preview: the aura and bottle tint follow the notes as they're typed.
  const families = useMemo(() => auraFamilies({ notes }), [notes]);
  const familyKey = families.join("|");

  const handlePickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow photo access to add a picture.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (result.canceled) return;

    setUploading(true);
    try {
      setPhotoURL(await uploadImage(result.assets[0].uri, "fragrance.jpg"));
      haptics.select();
    } catch (error: any) {
      Alert.alert("Upload failed", error.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setNameError("Give your fragrance a name.");
      return;
    }
    const user = auth.currentUser;
    if (!user) return;

    setSaving(true);
    try {
      await addDoc(collection(db, "fragrances"), {
        name: name.trim(),
        brand: brand.trim(),
        notes: notes.trim(),
        photoURL: photoURL || null,
        createdAt: new Date(),
        userId: user.uid,
        private: await getMyPrivacy(),
      });
      router.back();
      celebrate({
        families,
        count: (getCachedCollection()?.fragrances.length ?? 0) + 1,
        name: name.trim(),
        brand: brand.trim(),
      });
    } catch (error: any) {
      Alert.alert("Couldn't save fragrance", error.message);
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Animated.View entering={FadeInDown.duration(260)}>
        <Button
          title="Search Existing Fragrances"
          variant="soft"
          onPress={() => router.push("/catalog-search")}
          icon={<Ionicons name="search" size={18} color={colors.accentText} />}
        />
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(40).duration(260)} style={styles.rows}>
        <SuggestedFragrances />
        <RandomPicks />
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(80).duration(260)} style={styles.dividerRow}>
        <View style={[styles.line, { backgroundColor: colors.divider }]} />
        <Text style={{ color: colors.tertiaryText, fontSize: 13 }}>or add manually</Text>
        <View style={[styles.line, { backgroundColor: colors.divider }]} />
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(120).duration(260)} style={styles.photoWrap}>
        <Pressable
          onPress={handlePickImage}
          accessibilityRole="button"
          accessibilityLabel={photoURL ? "Change photo" : "Add photo"}
          style={({ pressed }) => [
            styles.photo,
            { backgroundColor: colors.placeholder, transform: [{ scale: pressed ? 0.96 : 1 }] },
          ]}
        >
          {uploading ? (
            <ActivityIndicator size="large" color={colors.accent} />
          ) : photoURL ? (
            <Image source={{ uri: photoURL }} style={styles.photoImage} />
          ) : (
            <>
              {/* Re-keyed so the aura fades in fresh when the notes change family. */}
              <Animated.View key={familyKey} entering={FadeIn.duration(300)} style={StyleSheet.absoluteFill}>
                <Aura families={families} width={PHOTO} height={PHOTO} />
              </Animated.View>
              <BottleSilhouette liquidFamily={families[0] ?? null} scale={(PHOTO * 0.58) / 64} />
            </>
          )}
        </Pressable>
        {!uploading ? (
          <View
            pointerEvents="none"
            style={[styles.cameraBadge, { backgroundColor: colors.accent, borderColor: colors.background }]}
          >
            <Ionicons name="camera" size={14} color={colors.onAccent} />
          </View>
        ) : null}
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(160).duration(260)} style={styles.fields}>
        <TextField
          label="Fragrance Name"
          value={name}
          onChangeText={(t) => {
            setName(t);
            if (nameError) setNameError(null);
          }}
          placeholder="e.g. Sauvage"
          error={nameError}
        />
        <TextField
          label="Brand"
          value={brand}
          onChangeText={setBrand}
          placeholder="e.g. Dior"
        />
        <TextField
          label="Notes"
          value={notes}
          onChangeText={setNotes}
          placeholder="e.g. Bergamot, pepper, ambroxan"
          multiline
        />
        {families.length > 0 ? (
          <Animated.View key={familyKey} entering={FadeIn.duration(220)} style={styles.readsAs}>
            <Text style={[styles.readsAsLabel, { color: colors.secondaryText }]}>Reads as</Text>
            {families.map((f) => (
              <View key={f} style={[styles.familyChip, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={[styles.familyDot, { backgroundColor: accordColor(f, theme) }]} />
                <Text style={[styles.familyText, { color: colors.text }]}>{accordLabel(f, "short")}</Text>
              </View>
            ))}
          </Animated.View>
        ) : null}
      </Animated.View>

      <View style={{ marginTop: 8, marginBottom: 24 }}>
        <Button title="Save Fragrance" onPress={handleSave} loading={saving} />
      </View>
    </ScrollView>
  );
}

const PHOTO = 120;

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16 },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  line: { flex: 1, height: 1 },
  photoWrap: { alignSelf: "center" },
  photo: {
    width: PHOTO,
    height: PHOTO,
    borderRadius: radii.xl,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    overflow: "hidden",
  },
  photoImage: { width: "100%", height: "100%" },
  cameraBadge: {
    position: "absolute",
    right: -4,
    bottom: -4,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  fields: { gap: 16 },
  rows: { gap: 24 },
  readsAs: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: -6 },
  readsAsLabel: { fontSize: 13 },
  familyChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  familyDot: { width: 8, height: 8, borderRadius: 4 },
  familyText: { fontSize: 13, fontWeight: "500" },
});
