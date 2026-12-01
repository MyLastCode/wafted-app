import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "../ui/Text";
import Animated, { FadeInDown } from "react-native-reanimated";
import { fonts } from "../../constants/fonts";
import { radii } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";
import { accordProfile, auraFamilies } from "../../lib/accordProfile";
import { scentOfTheDay } from "../../lib/catalogFamilies";
import { IndexedEntry } from "../../services/catalogCache";
import { AccordBar } from "../liveliness/AccordBar";
import { Aura } from "../liveliness/Aura";
import { BottleSilhouette } from "../liveliness/BottleSilhouette";
import Button from "../ui/Button";

const HERO_H = 168;

// One featured bottle a day, the same for every collector (see
// lib/catalogFamilies.ts). Big aura header in its own accord colours, its
// accord breakdown, and quick ways to read more or add it.
export function ScentOfTheDay({ catalog, gutter = 20 }: { catalog: IndexedEntry[]; gutter?: number }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const pick = useMemo(() => scentOfTheDay(catalog), [catalog]);
  const shares = useMemo(() => (pick ? accordProfile({ accords: pick.accords }, 4) : []), [pick]);
  const families = useMemo(() => (pick ? auraFamilies({ accords: pick.accords }) : []), [pick]);

  if (!pick) return null;
  const cardW = width - gutter * 2;
  const maxPercent = Math.max(...shares.map((s) => s.percent), 1);
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  return (
    <Animated.View
      entering={FadeInDown.duration(320)}
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      <View style={{ height: HERO_H }}>
        <Aura families={families} width={cardW} height={HERO_H} />
        <View style={[StyleSheet.absoluteFill, styles.heroContent]}>
          <View style={[styles.badge, { backgroundColor: colors.card }]}>
            <Ionicons name="sparkles" size={12} color={colors.accentText} />
            <Text style={[styles.badgeText, { color: colors.text }]}>Scent of the Day</Text>
          </View>
          <BottleSilhouette liquidFamily={families[0] ?? null} scale={(HERO_H * 0.62) / 64} />
        </View>
      </View>

      <View style={styles.body}>
        <Text style={[styles.date, { color: colors.secondaryText }]}>{today}</Text>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
          {pick.name}
        </Text>
        <Text style={[styles.brand, { color: colors.secondaryText }]} numberOfLines={1}>
          {pick.brand}
          {pick.year ? ` · ${pick.year}` : ""}
        </Text>

        <View style={styles.bars}>
          {shares.map((s, i) => (
            <AccordBar key={s.family} family={s.family} percent={s.percent} index={i} maxPercent={maxPercent} />
          ))}
        </View>

        <View style={styles.actions}>
          <Button
            title="Details"
            variant="outline"
            size="sm"
            onPress={() => router.push(`/fragrance/${pick.id}`)}
            style={styles.action}
          />
          <Button
            title="Add to shelf"
            size="sm"
            onPress={() => router.push({ pathname: "/add-from-catalog", params: { id: pick.id } })}
            icon={<Ionicons name="add" size={16} color={colors.onAccent} />}
            style={styles.action}
          />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.xl,
    borderCurve: "continuous",
    borderWidth: 1,
    overflow: "hidden",
  },
  heroContent: { alignItems: "center", justifyContent: "center" },
  badge: {
    position: "absolute",
    top: 12,
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    height: 26,
    borderRadius: 13,
  },
  badgeText: { fontSize: 12, fontWeight: "700" },
  body: { padding: 16, gap: 2 },
  date: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6 },
  name: { fontFamily: fonts.semiBold, fontSize: 22, marginTop: 2 },
  brand: { fontSize: 14 },
  bars: { gap: 10, marginTop: 14 },
  actions: { flexDirection: "row", gap: 10, marginTop: 16 },
  action: { flex: 1 },
});
