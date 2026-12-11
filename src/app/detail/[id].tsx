import { Ionicons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { deleteDoc, doc, getDoc, updateDoc } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Text } from "../../components/ui/Text";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { auth, db } from "../../../firebaseConfig";
import { AccordBar } from "../../components/liveliness/AccordBar";
import { Aura } from "../../components/liveliness/Aura";
import { BottleSilhouette } from "../../components/liveliness/BottleSilhouette";
import RemoteImage from "../../components/RemoteImage";
import { useUndoToast } from "../../components/UndoToast";
import Button from "../../components/ui/Button";
import TextField from "../../components/ui/TextField";
import { radii, ThemeColors } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";
import { bottleArtFor } from "../../lib/bottleArt";
import { uploadImage } from "../../lib/cloudinary";
import { accordProfile } from "../../lib/accordProfile";

// Extra detail pulled from the catalog entry this fragrance was added from.
type CatalogInfo = {
  year: number | null;
  gender: string | null;
  notesTop: string[];
  notesMiddle: string[];
  notesBase: string[];
  accords: string[];
};

// Aura header: full height at rest, collapses as you scroll.
const HEADER_MAX = 270;
const HEADER_MIN = 96;
const COLLAPSE_DISTANCE = HEADER_MAX - HEADER_MIN;
const HERO_SIZE = 176;
const DEFAULT_TITLE = "Fragrance Detail";

export default function FragranceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const showUndo = useUndoToast();
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [notes, setNotes] = useState("");
  const [photoURL, setPhotoURL] = useState<string | null>(null);
  // Accords saved on the collection item (bottles added from the catalog).
  const [ownAccords, setOwnAccords] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<CatalogInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  // Other collectors' fragrances open here too, read-only.
  const [isOwner, setIsOwner] = useState(false);

  const { colors } = useTheme();
  const styles = createStyles(colors);
  const navigation = useNavigation();
  const { width: screenW } = useWindowDimensions();

  // Main accords with percentages: catalog accords first, then the item's
  // own accords, then notes (tiers if we have them, else what was typed).
  const accords = useMemo(
    () =>
      accordProfile({
        accords: catalog?.accords.length ? catalog.accords : ownAccords,
        notesTop: catalog?.notesTop,
        notesMiddle: catalog?.notesMiddle,
        notesBase: catalog?.notesBase,
        notes,
      }),
    [catalog, ownAccords, notes],
  );
  const families = accords.slice(0, 3).map((a) => a.family);

  // Scroll-linked header: the aura fades to 55% and the header shrinks
  // from 270 to 96; the nav title swaps to the fragrance's name.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  const [collapsed, setCollapsed] = useState(false);
  useAnimatedReaction(
    () => scrollY.get() > COLLAPSE_DISTANCE - 20,
    (now, before) => {
      if (now !== before) scheduleOnRN(setCollapsed, now);
    },
  );
  useEffect(() => {
    navigation.setOptions({ title: collapsed && name ? name : DEFAULT_TITLE });
  }, [collapsed, name, navigation]);

  const headerStyle = useAnimatedStyle(() => ({
    height: interpolate(
      scrollY.get(),
      [0, COLLAPSE_DISTANCE],
      [HEADER_MAX, HEADER_MIN],
      Extrapolation.CLAMP,
    ),
  }));
  const auraStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.get(), [0, COLLAPSE_DISTANCE], [1, 0.55], Extrapolation.CLAMP),
  }));
  const heroStyle = useAnimatedStyle(() => {
    const t = interpolate(scrollY.get(), [0, COLLAPSE_DISTANCE * 0.8], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: 1 - t,
      transform: [{ translateY: -t * 40 }, { scale: 1 - t * 0.35 }],
    };
  });

  useEffect(() => {
    const load = async () => {
      if (!id) return;
      const docSnap = await getDoc(doc(db, "fragrances", id));
      if (docSnap.exists()) {
        const data = docSnap.data();
        setName(data.name || "");
        setBrand(data.brand || "");
        setNotes(data.notes || "");
        setPhotoURL(data.photoURL || null);
        setOwnAccords(Array.isArray(data.accords) ? data.accords : []);
        setIsOwner(data.userId === auth.currentUser?.uid);

        if (data.catalogFragranceId) {
          try {
            const catSnap = await getDoc(
              doc(db, "fragrances", data.catalogFragranceId),
            );
            if (catSnap.exists()) {
              const c = catSnap.data();
              setCatalog({
                year: c.year ?? null,
                gender: c.gender ?? null,
                notesTop: c.notesTop || [],
                notesMiddle: c.notesMiddle || [],
                notesBase: c.notesBase || [],
                accords: c.accords || [],
              });
            }
          } catch (error) {
            console.error("Error loading catalog details:", error);
          }
        }
      }
      setLoading(false);
    };
    load();
  }, [id]);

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
    } catch (error: any) {
      console.error("Error uploading image:", error);
      Alert.alert("Upload failed", error.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    if (!id || !name.trim()) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, "fragrances", id), {
        name: name.trim(),
        brand: brand.trim(),
        notes: notes.trim(),
        photoURL: photoURL || null,
      });
      router.back();
    } catch (error: any) {
      Alert.alert("Couldn't save changes", error.message);
      setSaving(false);
    }
  };

  // Goes straight back to the collection with an Undo toast; the fragrance
  // is only deleted once the toast times out.
  const handleDelete = () => {
    if (!id) return;
    router.back();
    showUndo({
      message: `Removed ${name.trim() || "fragrance"}`,
      hideIds: [id],
      onCommit: () => deleteDoc(doc(db, "fragrances", id)),
      onError: () =>
        Alert.alert("Couldn't delete fragrance", "It's back in your collection."),
    });
  };

  if (loading)
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );

  // Prefer the catalog's top/heart/base tiers; otherwise fall back to the
  // comma-separated notes the user typed.
  const typedNotes = notes
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);
  const tiers = catalog
    ? [
        { label: "TOP", items: catalog.notesTop },
        { label: "HEART", items: catalog.notesMiddle },
        { label: "BASE", items: catalog.notesBase },
      ].filter((t) => t.items.length > 0)
    : [];
  const showTiers = tiers.length > 0;
  const showTypedNotes = !showTiers && typedNotes.length > 0;

  const subtitle = [brand, catalog?.year].filter(Boolean).join(" · ");

  const art = bottleArtFor(brand, name);

  return (
    <View style={styles.container}>
      <Animated.ScrollView
        style={styles.container}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: HEADER_MAX, paddingBottom: 40 }}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
      <View style={styles.content}>
        <View style={{ gap: 6 }}>
          <Text style={styles.title}>{name || "Untitled fragrance"}</Text>
          <View style={styles.subtitleRow}>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            {catalog?.gender ? (
              <View style={styles.genderTag}>
                <Text style={styles.genderText}>{catalog.gender}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {accords.length > 0 ? (
          <View style={{ gap: 14 }}>
            <Text style={styles.eyebrow}>Main accords</Text>
            <View style={styles.accordStack}>
              {accords.map((a, i) => (
                <AccordBar
                  key={a.family}
                  family={a.family}
                  percent={a.percent}
                  maxPercent={accords[0].percent}
                  index={i}
                />
              ))}
            </View>
          </View>
        ) : null}

        {showTiers || showTypedNotes ? (
          <View style={{ gap: 12 }}>
            <Text style={styles.sectionTitle}>Notes</Text>
            <View style={styles.pyramid}>
              {showTiers
                ? tiers.map((tier) => (
                    <View key={tier.label} style={styles.tierRow}>
                      <Text style={styles.tierLabel}>{tier.label}</Text>
                      <View style={styles.pillWrap}>
                        {tier.items.map((n) => (
                          <NotePill key={n} label={n} colors={colors} />
                        ))}
                      </View>
                    </View>
                  ))
                : (
                    <View style={styles.pillWrap}>
                      {typedNotes.map((n) => (
                        <NotePill key={n} label={n} colors={colors} />
                      ))}
                    </View>
                  )}
            </View>
          </View>
        ) : null}

        {isOwner ? (
          <>
            <View style={styles.divider} />

            <Text style={styles.sectionTitle}>Edit details</Text>
            <TextField label="Fragrance Name" value={name} onChangeText={setName} />
            <TextField label="Brand" value={brand} onChangeText={setBrand} />
            <TextField
              label="Notes"
              value={notes}
              onChangeText={setNotes}
              multiline
              placeholder="e.g. Bergamot, pepper, ambroxan"
            />

            <View style={{ gap: 12, marginTop: 8 }}>
              <Button
                title="Save Changes"
                onPress={handleSave}
                loading={saving}
                disabled={uploading || !name.trim()}
              />
              <Button
                title="Delete Fragrance"
                variant="danger"
                onPress={handleDelete}
                disabled={saving}
              />
            </View>
          </>
        ) : null}
      </View>
      </Animated.ScrollView>

      {/* Aura header, drawn over the top of the scroll view. */}
      <Animated.View style={[styles.header, headerStyle]} pointerEvents="box-none">
        <Animated.View style={[StyleSheet.absoluteFill, auraStyle]} pointerEvents="none">
          <Aura
            families={families}
            width={screenW}
            height={HEADER_MAX}
            surface={colors.background}
          />
        </Animated.View>
        {/* Fade into the page along the bottom 90 px. */}
        <LinearGradient
          colors={[colors.background + "00", colors.background]}
          style={styles.headerFade}
          pointerEvents="none"
        />
        <Animated.View style={[styles.heroWrap, heroStyle]} pointerEvents="box-none">
          <Pressable
            onPress={handlePickImage}
            disabled={!isOwner}
            accessibilityRole={isOwner ? "button" : "image"}
            accessibilityLabel={isOwner ? "Change photo" : name}
          >
            {photoURL ? (
              <RemoteImage uri={photoURL} style={styles.heroPhoto} />
            ) : art ? (
              <ExpoImage source={art} style={styles.heroArt} contentFit="contain" />
            ) : (
              <BottleSilhouette liquidFamily={families[0]} scale={150 / 64} />
            )}
            {uploading ? (
              <View style={[styles.heroPhoto, styles.heroOverlay]}>
                <ActivityIndicator size="large" color="#fff" />
              </View>
            ) : null}
            {isOwner ? (
              <View style={styles.cameraBadge}>
                <Ionicons name="camera" size={16} color={colors.onAccent} />
              </View>
            ) : null}
          </Pressable>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function NotePill({ label, colors }: { label: string; colors: ThemeColors }) {
  return (
    <View
      style={{
        backgroundColor: colors.accentBackground,
        paddingHorizontal: 11,
        paddingVertical: 5,
        borderRadius: 12,
      }}
    >
      <Text style={{ color: colors.accentText, fontSize: 12, fontWeight: "500" }}>
        {label}
      </Text>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.background,
    },
    header: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      overflow: "hidden",
    },
    headerFade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 90 },
    heroWrap: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: HEADER_MAX,
      alignItems: "center",
      justifyContent: "center",
    },
    heroPhoto: {
      width: HERO_SIZE,
      height: HERO_SIZE,
      borderRadius: radii.xl,
      borderCurve: "continuous",
    },
    heroArt: { width: HERO_SIZE, height: HERO_SIZE },
    heroOverlay: {
      position: "absolute",
      top: 0,
      left: 0,
      backgroundColor: "rgba(0,0,0,0.35)",
      alignItems: "center",
      justifyContent: "center",
    },
    accordStack: { gap: 14 },
    eyebrow: { fontSize: 15, fontWeight: "500", color: colors.tertiaryText },
    cameraBadge: {
      position: "absolute",
      right: -8,
      bottom: -8,
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    content: { padding: 20, gap: 16 },
    title: { fontSize: 38, fontWeight: "800", letterSpacing: -1, color: colors.text },
    subtitleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    subtitle: { fontSize: 15, color: colors.secondaryText },
    genderTag: {
      backgroundColor: colors.accentBackground,
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: 10,
    },
    genderText: { fontSize: 12, fontWeight: "500", color: colors.accentText },
    sectionTitle: { fontSize: 20, fontWeight: "700", color: colors.text },
    pyramid: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.divider,
      borderRadius: radii.xl,
      padding: 16,
      gap: 14,
    },
    tierRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    tierLabel: {
      width: 52,
      fontSize: 11,
      fontWeight: "600",
      letterSpacing: 1,
      color: colors.tertiaryText,
    },
    pillWrap: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 6 },
    divider: { height: 1, backgroundColor: colors.divider, marginVertical: 4 },
  });
}
