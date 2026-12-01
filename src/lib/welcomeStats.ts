import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  Timestamp,
  where,
} from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";
import { fetchCollection } from "../services/collectionCache";

// The numbers on the Welcome Back screen (shown while a saved session is
// restored on launch).

export type WelcomeStats = {
  displayName: string;
  photoURL: string | null;
  // null = couldn't load (shown as "—"; never a reason to sign out).
  fragranceCount: number | null;
  // Spritzes on your posts since the last time this device showed the count.
  newReactions: number | null;
  // Days in a row you've shared what you're wearing (today or yesterday counts
  // as still going).
  wearStreak: number | null;
};

const seenKey = (uid: string) => `welcomeSpritzSeen:${uid}`;

async function newReactionCount(uid: string): Promise<number> {
  const snap = await getDocs(query(collection(db, "posts"), where("userId", "==", uid)));
  const total = snap.docs.reduce((sum, d) => sum + (Number(d.data().spritzCount) || 0), 0);
  const raw = await AsyncStorage.getItem(seenKey(uid)).catch(() => null);
  await AsyncStorage.setItem(seenKey(uid), String(total)).catch(() => {});
  // First launch on this device: nothing is "new" yet.
  if (raw === null) return 0;
  return Math.max(0, total - Number(raw));
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

// Consecutive local days with a "Wearing today" story, counting back from
// today (or from yesterday, if you haven't posted yet today).
export function streakFromDates(dates: Date[], now = new Date()): number {
  const days = new Set(dates.map(dayKey));
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

async function wearStreak(uid: string): Promise<number> {
  const snap = await getDocs(
    query(
      collection(db, "stories"),
      where("userId", "==", uid),
      orderBy("createdAt", "desc"),
      limit(120),
    ),
  );
  const dates = snap.docs
    .map((d) => d.data().createdAt)
    .filter((c): c is Timestamp => c instanceof Timestamp)
    .map((c) => c.toDate());
  return streakFromDates(dates);
}

function orNull<T>(p: Promise<T>): Promise<T | null> {
  return p.catch((e) => {
    console.warn("Welcome Back stat failed:", e);
    return null;
  });
}

// Only the session check can fail this; the stats fall back to null.
export async function loadWelcomeStats(): Promise<WelcomeStats> {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  // Confirms the saved session is still good: refreshes the token if it has
  // expired, and fails if the account was disabled or deleted.
  await user.getIdToken();
  const [collectionData, newReactions, streak] = await Promise.all([
    orNull(fetchCollection()),
    orNull(newReactionCount(user.uid)),
    orNull(wearStreak(user.uid)),
  ]);
  return {
    displayName: collectionData?.profile.displayName || user.displayName || "",
    photoURL: collectionData?.profile.photoURL ?? user.photoURL ?? null,
    fragranceCount: collectionData ? collectionData.fragrances.length : null,
    newReactions,
    wearStreak: streak,
  };
}
