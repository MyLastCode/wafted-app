import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "./ui/Text";
import { ThemeColors } from "../constants/theme";

export function ProfileStats({
  fragranceCount,
  followerCount,
  followingCount,
  colors,
  onPressFollowers,
  onPressFollowing,
  inline = false,
}: {
  // null when hidden (a private account you don't follow).
  fragranceCount: number | null;
  followerCount: number;
  followingCount: number;
  colors: ThemeColors;
  // When set, the Followers / Following counts become tappable.
  onPressFollowers?: () => void;
  onPressFollowing?: () => void;
  // v3: left-aligned under the name, beside the avatar.
  inline?: boolean;
}) {
  const styles = createStyles(colors);

  return (
    <View style={[styles.row, inline && styles.inlineRow]}>
      <View style={[styles.item, !inline && styles.centered]}>
        <Text style={styles.number}>{fragranceCount ?? "–"}</Text>
        <Text style={styles.label}>Fragrances</Text>
      </View>
      <Pressable
        style={[styles.item, !inline && styles.centered]}
        onPress={onPressFollowers}
        disabled={!onPressFollowers}
        hitSlop={8}
        accessibilityRole={onPressFollowers ? "button" : undefined}
        accessibilityLabel={`${followerCount} followers`}
      >
        <Text style={styles.number}>{followerCount}</Text>
        <Text style={styles.label}>Followers</Text>
      </Pressable>
      <Pressable
        style={[styles.item, !inline && styles.centered]}
        onPress={onPressFollowing}
        disabled={!onPressFollowing}
        hitSlop={8}
        accessibilityRole={onPressFollowing ? "button" : undefined}
        accessibilityLabel={`${followingCount} following`}
      >
        <Text style={styles.number}>{followingCount}</Text>
        <Text style={styles.label}>Following</Text>
      </Pressable>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    row: {
      flexDirection: "row",
      justifyContent: "space-around",
    },
    inlineRow: { justifyContent: "flex-start", gap: 26 },
    item: { alignItems: "flex-start" },
    centered: { alignItems: "center" },
    number: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.text,
      // Fixed-width digits, so counts don't shift sideways as they change.
      fontVariant: ["tabular-nums"],
    },
    label: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 2,
    },
  });
}
