import AsyncStorage from "@react-native-async-storage/async-storage";

// Users stay signed in as long as they open the app at least once every
// 30 days. Firebase sessions never expire on their own, so we enforce the
// window ourselves with a "last opened" timestamp on the device.
const STORAGE_KEY = "lastActiveAt";
export const INACTIVITY_LIMIT_MS = 30 * 24 * 60 * 60 * 1000;

// True when the saved timestamp is older than the limit. No timestamp (fresh
// sign-in, or first launch after this feature shipped) counts as active.
export async function isSessionExpired(now = Date.now()): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const last = Number(raw);
    return Number.isFinite(last) && now - last > INACTIVITY_LIMIT_MS;
  } catch {
    return false;
  }
}

export async function markActive(now = Date.now()): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, String(now)).catch(() => {});
}

export async function clearActivity(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
}
