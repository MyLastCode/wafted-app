import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "../ui/Text";
import { radii } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";
import { haptics } from "../../lib/haptics";
import { BottleCard, BottleFragrance } from "./BottleCard";

const TILE = 64;

// Edit Profile: choose up to four of your own bottles, in order. Tap a
// bottle to add it to the next free slot; tap it again (or its slot) to
// take it out.
export function Signature4Picker({
  fragrances,
  value,
  onChange,
}: {
  fragrances: BottleFragrance[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const { colors } = useTheme();
  const byId = new Map(fragrances.map((f) => [f.id, f]));
  const picked = value.filter((id) => byId.has(id));
  const full = picked.length >= 4;

  const toggle = (id: string) => {
    haptics.select();
    if (picked.includes(id)) onChange(picked.filter((x) => x !== id));
    else if (!full) onChange([...picked, id]);
  };

  return (
    <View style={{ gap: 12 }}>
      <View>
        <Text style={[styles.label, { color: colors.text }]}>Signature 4</Text>
        <Text style={[styles.hint, { color: colors.secondaryText }]}>
          The bottles you want to be known for, in order.
        </Text>
      </View>

      <View style={styles.slots}>
        {[0, 1, 2, 3].map((i) => {
          const f = picked[i] ? byId.get(picked[i]) : undefined;
          return f ? (
            <BottleCard
              key={f.id}
              type="signature-slot"
              fragrance={f}
              onPress={() => toggle(f.id)}
            />
          ) : (
            <BottleCard key={`empty-${i}`} type="empty" label={`Empty slot ${i + 1}`} />
          );
        })}
      </View>

      {fragrances.length === 0 ? (
        <Text style={[styles.hint, { color: colors.tertiaryText }]}>
          Add bottles to your collection to pick your Signature 4.
        </Text>
      ) : (
        <View style={styles.grid}>
          {fragrances.map((f) => {
            const position = picked.indexOf(f.id);
            const selected = position >= 0;
            const disabled = !selected && full;
            return (
              <Pressable
                key={f.id}
                onPress={() => toggle(f.id)}
                disabled={disabled}
                style={({ pressed }) => [
                  styles.tile,
                  { opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled }}
                accessibilityLabel={
                  selected ? `${f.name}, signature ${position + 1}` : f.name
                }
              >
                <View
                  style={[
                    styles.tileRing,
                    { borderColor: selected ? colors.accent : "transparent" },
                  ]}
                >
                  <BottleCard type="grid" fragrance={f} size={TILE} />
                </View>
                {selected ? (
                  <View style={[styles.badge, { backgroundColor: colors.accent }]}>
                    <Text style={[styles.badgeText, { color: colors.onAccent }]}>
                      {position + 1}
                    </Text>
                  </View>
                ) : full ? null : (
                  <View style={[styles.badge, styles.addBadge, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Feather name="plus" size={12} color={colors.secondaryText} />
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 15, fontWeight: "600" },
  hint: { fontSize: 13, marginTop: 2 },
  slots: { flexDirection: "row", justifyContent: "space-between" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: { width: TILE + 6 },
  tileRing: {
    borderWidth: 2,
    borderRadius: radii.lg + 3,
    padding: 1,
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  addBadge: { borderWidth: StyleSheet.hairlineWidth },
  badgeText: { fontSize: 12, fontWeight: "700" },
});
