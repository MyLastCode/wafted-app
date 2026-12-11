import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  query,
  where,
} from "firebase/firestore";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../../components/ui/Text";
import { db } from "../../../firebaseConfig";
import FragranceImage from "../../components/FragranceImage";
import Button from "../../components/ui/Button";
import Chip from "../../components/ui/Chip";
import { fonts } from "../../constants/fonts";
import { radii, ThemeColors } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";
import { comparePricesUrl } from "../../lib/priceComparison";

// The main page for a catalog fragrance: opened from Discover search and
// "Fragrances for you". Shows its notes and accords, how many collectors
// own it, and where to compare prices.

type CatalogFragrance = {
  name: string;
  brand: string;
  year: number | null;
  photoURL: string | null;
  accords: string[];
  notesTop: string[];
  notesMiddle: string[];
  notesBase: string[];
};

const PYRAMID: { key: "notesTop" | "notesMiddle" | "notesBase"; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "notesTop", label: "Top", icon: "sunny-outline" },
  { key: "notesMiddle", label: "Heart", icon: "heart-outline" },
  { key: "notesBase", label: "Base", icon: "leaf-outline" },
];

export default function FragranceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const [fragrance, setFragrance] = useState<CatalogFragrance | null>(null);
  const [loading, setLoading] = useState(true);
  const [ownerCount, setOwnerCount] = useState<number | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    getDoc(doc(db, "fragrances", id))
      .then((snap) => {
        if (cancelled || !snap.exists()) return;
        const d = snap.data();
        setFragrance({
          name: d.name || "",
          brand: d.brand || "",
          year: d.year ?? null,
          photoURL: d.photoURL || null,
          accords: d.accords || [],
          notesTop: d.notesTop || [],
          notesMiddle: d.notesMiddle || [],
          notesBase: d.notesBase || [],
        });
      })
      .catch((e) => console.error("Error loading fragrance:", e))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    // A count query is one read, however many collectors own it. It's a
    // nice-to-have, so a failure just hides the line. Only public
    // collections are counted (the rules won't count private ones).
    getCountFromServer(
      query(
        collection(db, "fragrances"),
        where("catalogFragranceId", "==", id),
        where("private", "==", false),
      ),
    )
      .then((snap) => {
        if (!cancelled) setOwnerCount(snap.data().count);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!fragrance) {
    return (
      <View style={styles.centered}>
        <Text style={styles.muted}>This fragrance couldn&apos;t be found.</Text>
      </View>
    );
  }

  const hasNotes = PYRAMID.some(({ key }) => fragrance[key].length > 0);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: fragrance.brand }} />

      <View style={styles.hero}>
        <FragranceImage
          uri={fragrance.photoURL}
          name={fragrance.name}
          brand={fragrance.brand}
          accords={fragrance.accords}
          style={styles.heroImage}
        />
        <Text style={styles.name}>{fragrance.name}</Text>
        <Text style={styles.brand}>
          {fragrance.brand}
          {fragrance.year ? ` · ${fragrance.year}` : ""}
        </Text>
        {ownerCount ? (
          <Text style={styles.owners}>
            In {ownerCount.toLocaleString()}{" "}
            {ownerCount === 1 ? "collection" : "collections"}
          </Text>
        ) : null}
      </View>

      <Button
        title="Add to Collection"
        onPress={() =>
          router.push({ pathname: "/add-from-catalog", params: { id } })
        }
        icon={<Ionicons name="add" size={18} color={colors.onAccent} />}
      />

      {fragrance.accords.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Main accords</Text>
          <View style={styles.accords}>
            {fragrance.accords.map((accord, i) => (
              <AccordBar
                key={accord}
                label={accord}
                // Catalog accords are ordered strongest first; the bars
                // show that order rather than exact strengths.
                strength={1 - (i / Math.max(fragrance.accords.length, 1)) * 0.7}
                colors={colors}
              />
            ))}
          </View>
        </View>
      ) : null}

      {hasNotes ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Notes</Text>
          <View style={styles.card}>
            {PYRAMID.filter(({ key }) => fragrance[key].length > 0).map(
              ({ key, label, icon }, i) => (
                <View
                  key={key}
                  style={[styles.tier, i > 0 && styles.tierDivider]}
                >
                  <View style={styles.tierHeader}>
                    <Ionicons name={icon} size={16} color={colors.accent} />
                    <Text style={styles.tierLabel}>{label}</Text>
                  </View>
                  <View style={styles.chips}>
                    {fragrance[key].map((note) => (
                      <Chip key={note} label={note} />
                    ))}
                  </View>
                </View>
              ),
            )}
          </View>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Best prices</Text>
        <Pressable
          style={({ pressed }) => [styles.card, styles.shopRow, pressed && { opacity: 0.85 }]}
          onPress={() =>
            WebBrowser.openBrowserAsync(
              comparePricesUrl(fragrance.name, fragrance.brand),
            )
          }
        >
          <View style={styles.shopIcon}>
            <Ionicons name="pricetags-outline" size={20} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.shopTitle}>Compare prices</Text>
            <Text style={styles.muted}>
              See discounter prices on BestFragrancePrices
            </Text>
          </View>
          <Ionicons name="open-outline" size={18} color={colors.tertiaryText} />
        </Pressable>
      </View>
    </ScrollView>
  );
}

function AccordBar({
  label,
  strength,
  colors,
}: {
  label: string;
  strength: number;
  colors: ThemeColors;
}) {
  return (
    <View
      style={{
        height: 30,
        borderRadius: radii.sm,
        backgroundColor: colors.accentBackground,
        overflow: "hidden",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: `${Math.round(strength * 100)}%`,
          backgroundColor: colors.accent,
          opacity: 0.35,
        }}
      />
      <Text
        style={{
          paddingHorizontal: 12,
          fontSize: 13,
          fontWeight: "600",
          color: colors.text,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 20, gap: 20, paddingBottom: 48 },
    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.background,
    },
    hero: { alignItems: "center", gap: 4 },
    heroImage: {
      width: 160,
      height: 160,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 12,
    },
    name: {
      fontFamily: fonts.semiBold,
      fontSize: 26,
      color: colors.text,
      textAlign: "center",
    },
    brand: { fontSize: 15, color: colors.secondaryText },
    owners: { fontSize: 13, color: colors.tertiaryText, marginTop: 2 },
    section: { gap: 10 },
    sectionTitle: {
      fontFamily: fonts.semiBold,
      fontSize: 17,
      color: colors.text,
    },
    accords: { gap: 6 },
    card: {
      backgroundColor: colors.card,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: colors.divider,
      padding: 16,
    },
    tier: { gap: 10 },
    tierDivider: {
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      paddingTop: 14,
      marginTop: 14,
    },
    tierHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
    tierLabel: { fontSize: 14, fontWeight: "600", color: colors.text },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    shopRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    shopIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.accentBackground,
      alignItems: "center",
      justifyContent: "center",
    },
    shopTitle: { fontSize: 15, fontWeight: "600", color: colors.text },
    muted: { fontSize: 13, color: colors.secondaryText },
  });
}
