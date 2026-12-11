import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

// Small device-local settings that non-React code also needs to read
// (haptics and sound fire from event handlers and animation callbacks).

export type Preferences = {
  // A soft spritz when you add a bottle or react. Off by default.
  spritzSound: boolean;
  // Taps and celebrations you can feel.
  haptics: boolean;
  // Collection view, remembered between visits.
  collectionView: "grid" | "shelf";
};

const DEFAULTS: Preferences = {
  spritzSound: false,
  haptics: true,
  collectionView: "grid",
};

const STORAGE_KEY = "preferences:v1";

let current: Preferences = DEFAULTS;
const listeners = new Set<() => void>();

// Loaded once at startup; until then the defaults apply.
AsyncStorage.getItem(STORAGE_KEY)
  .then((raw) => {
    if (!raw) return;
    current = { ...DEFAULTS, ...JSON.parse(raw) };
    listeners.forEach((l) => l());
  })
  .catch((err) => console.error("Error loading preferences:", err));

export function getPreferences(): Preferences {
  return current;
}

export function setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  current = { ...current, [key]: value };
  listeners.forEach((l) => l());
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(current)).catch((err) =>
    console.error("Error saving preferences:", err),
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribe, getPreferences, getPreferences);
}
