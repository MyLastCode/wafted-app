import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Toggle } from "../components/liveliness/Toggle";
import Button from "../components/ui/Button";
import { radii } from "../constants/theme";
import { ThemePreference, useTheme } from "../context/ThemeContext";
import { setPreference as setAppPreference, usePreferences } from "../lib/preferences";
import { signOutEverywhere } from "../lib/socialAuth";

const THEME_OPTIONS: { label: string; value: ThemePreference }[] = [
  { label: "System", value: "system" },
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
];

export default function SettingsScreen() {
  const { colors, preference, setPreference } = useTheme();
  const prefs = usePreferences();

  const handleLogout = () => {
    Alert.alert("Log Out", "Are you sure you want to log out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log Out",
        style: "destructive",
        onPress: async () => {
          try {
            await signOutEverywhere();
            // The root layout's auth listener redirects to /login once the
            // user becomes null, so no navigation is needed here.
          } catch (error) {
            console.error("Error signing out:", error);
          }
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      <Text style={[styles.sectionLabel, { color: colors.text }]}>Appearance</Text>

      <View style={[styles.toggleRow, { borderColor: colors.border }]}>
        {THEME_OPTIONS.map((option) => {
          const selected = preference === option.value;
          return (
            <Pressable
              key={option.value}
              style={[
                styles.option,
                { backgroundColor: selected ? colors.accent : colors.card },
              ]}
              onPress={() => setPreference(option.value)}
            >
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "600",
                  color: selected ? colors.onAccent : colors.text,
                }}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.sectionLabel, { color: colors.text }]}>Sounds & haptics</Text>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <SettingRow
          title="Spritz sound"
          detail="A soft spritz when you add a bottle or react. Off by default."
          colors={colors}
          right={
            <Toggle
              value={prefs.spritzSound}
              onValueChange={(v) => setAppPreference("spritzSound", v)}
              accessibilityLabel="Spritz sound"
            />
          }
        />
        <View style={[styles.rowDivider, { backgroundColor: colors.divider }]} />
        <SettingRow
          title="Haptics"
          detail="Taps and celebrations you can feel."
          colors={colors}
          right={
            <Toggle
              value={prefs.haptics}
              onValueChange={(v) => setAppPreference("haptics", v)}
              accessibilityLabel="Haptics"
            />
          }
        />
        <View style={[styles.rowDivider, { backgroundColor: colors.divider }]} />
        <SettingRow
          title="Reduce motion"
          detail="Follows your system setting. Swaps animations for fades."
          colors={colors}
          right={<Text style={{ fontSize: 15, color: colors.tertiaryText }}>System</Text>}
        />
      </View>

      <Text style={[styles.sectionLabel, { color: colors.text }]}>Privacy</Text>
      <View style={[styles.linkGroup, { borderColor: colors.border }]}>
        <Pressable
          style={({ pressed }) => [
            styles.linkRow,
            { backgroundColor: pressed ? colors.divider : colors.card },
          ]}
          onPress={() => router.push("/blocked")}
        >
          <Text style={[styles.linkText, { color: colors.text }]}>
            Blocked collectors
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.tertiaryText} />
        </Pressable>
      </View>

      <View style={styles.spacer} />
      <Button title="Log Out" variant="danger" onPress={handleLogout} />
      <Button
        title="Delete Account"
        variant="outline"
        onPress={() => router.push("/delete-account")}
      />
    </ScrollView>
  );
}

function SettingRow({
  title,
  detail,
  right,
  colors,
}: {
  title: string;
  detail: string;
  right: React.ReactNode;
  colors: ReturnType<typeof useTheme>["colors"];
}) {
  return (
    <View style={styles.settingRow}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.linkText, { color: colors.text, fontWeight: "500" }]}>{title}</Text>
        <Text style={{ fontSize: 13, lineHeight: 18, color: colors.secondaryText }}>{detail}</Text>
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingTop: 28, paddingBottom: 40, gap: 12 },
  sectionLabel: { fontSize: 16, fontWeight: "600" },
  toggleRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: radii.md,
    overflow: "hidden",
    marginBottom: 20,
  },
  option: { flex: 1, paddingVertical: 11, alignItems: "center" },
  linkGroup: {
    borderWidth: 1,
    borderRadius: radii.md,
    overflow: "hidden",
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  linkText: { fontSize: 15 },
  card: {
    borderWidth: 1,
    borderRadius: radii.lg,
    borderCurve: "continuous",
    overflow: "hidden",
    marginBottom: 20,
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowDivider: { height: StyleSheet.hairlineWidth, marginLeft: 14 },
  spacer: { height: 16 },
});
