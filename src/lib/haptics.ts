import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import { getPreferences } from "./preferences";

// The v3 haptics map. Everything goes through here so the Haptics setting
// is always respected. Failures (simulators, web) are ignored.
function run(fn: () => Promise<void>) {
  if (Platform.OS === "web" || !getPreferences().haptics) return;
  fn().catch(() => {});
}

export const haptics = {
  // Selections, tab switch, toggles, SOTD pick.
  select: () => run(() => Haptics.selectionAsync()),
  // Spritz, Follow.
  medium: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  // Add to Collection, Milestone unlocked.
  success: () =>
    run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
};
