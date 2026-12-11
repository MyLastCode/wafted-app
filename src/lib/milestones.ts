import AsyncStorage from "@react-native-async-storage/async-storage";
import { auth } from "../../firebaseConfig";

// Collection sizes worth celebrating. Each one is shown once per account
// (remembered on this device).
export const MILESTONES = [5, 10, 25, 50, 100, 250];

export const MILESTONE_MESSAGES: Record<number, string> = {
  5: "Your collection is taking root.",
  10: "Double digits. That's a real wardrobe.",
  25: "Twenty-five bottles. You're a true collector.",
  50: "Fifty bottles. Your shelf must be glowing.",
  100: "A hundred bottles. Legendary.",
  250: "Two hundred fifty. Are you opening a boutique?",
};

const key = (uid: string) => `milestonesShown:${uid}`;

// Returns the milestone to celebrate now, or null. A returning user who's
// already past several gets just the biggest one, and all of them are then
// marked as shown so they never repeat (even if bottles are deleted and
// re-added).
export async function milestoneToCelebrate(count: number): Promise<number | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;

  const reached = MILESTONES.filter((m) => m <= count);
  if (reached.length === 0) return null;

  let shown: number[] = [];
  try {
    const raw = await AsyncStorage.getItem(key(uid));
    shown = raw ? (JSON.parse(raw) as number[]) : [];
  } catch {
    return null; // if storage fails, skip rather than risk repeating
  }

  const pending = reached.filter((m) => !shown.includes(m));
  if (pending.length === 0) return null;

  const updated = [...new Set([...shown, ...reached])];
  await AsyncStorage.setItem(key(uid), JSON.stringify(updated)).catch(() => {});
  return Math.max(...pending);
}
