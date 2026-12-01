import { StyleSheet, View } from "react-native";
import { Text } from "../ui/Text";
import { fonts } from "../../constants/fonts";
import { useTheme } from "../../context/ThemeContext";
import { BottleCard, BottleFragrance } from "./BottleCard";

// "Signature 4": the four bottles someone wants to be known for. Your own
// shows an Edit link and empty slots that open Edit Profile; someone
// else's is read-only and only shows the bottles they picked.
export function Signature4({
  title,
  ids,
  fragrances,
  onEdit,
  onOpen,
}: {
  title: string;
  ids: string[];
  fragrances: BottleFragrance[];
  // Own profile only.
  onEdit?: () => void;
  onOpen: (id: string) => void;
}) {
  const { colors } = useTheme();
  const byId = new Map(fragrances.map((f) => [f.id, f]));
  // Skip ids whose bottle has since been deleted.
  const picked = ids.map((id) => byId.get(id)).filter(Boolean) as BottleFragrance[];

  if (!onEdit && picked.length === 0) return null;

  const slots = onEdit ? [0, 1, 2, 3] : picked.map((_, i) => i);

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        {onEdit ? (
          <Text
            style={[styles.edit, { color: colors.tertiaryText }]}
            onPress={onEdit}
            accessibilityRole="button"
            accessibilityLabel="Edit Signature 4"
            suppressHighlighting
          >
            Edit
          </Text>
        ) : null}
      </View>
      <View style={[styles.row, !onEdit && styles.rowReadOnly]}>
        {slots.map((i) => {
          const f = picked[i];
          return f ? (
            <BottleCard
              key={f.id}
              type="signature-slot"
              fragrance={f}
              onPress={() => onOpen(f.id)}
            />
          ) : (
            <BottleCard
              key={`empty-${i}`}
              type="empty"
              label="Add to Signature 4"
              onPress={onEdit}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 20 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: 10,
  },
  title: { fontFamily: fonts.semiBold, fontSize: 18 },
  edit: { fontSize: 15, paddingVertical: 4, paddingLeft: 12 },
  row: { flexDirection: "row", justifyContent: "space-between" },
  rowReadOnly: { justifyContent: "flex-start", gap: 14 },
});
