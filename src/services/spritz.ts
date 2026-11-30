import {
  doc,
  getDoc,
  increment,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";

// Spritz reactions (v3; replaces likes). One doc per person per post at
// posts/{postId}/spritzes/{uid}, plus a spritzCount on the post that the
// security rules only let move together with that doc.

export const QUICK_REACTIONS = [
  { emoji: "🔥", label: "Fire" },
  { emoji: "💧", label: "Fresh" },
  { emoji: "🌸", label: "Floral" },
  { emoji: "🪵", label: "Woody" },
  { emoji: "✨", label: "Sparkle" },
] as const;

export type SpritzState = { spritzed: boolean; emoji: string | null };

// Which of these posts I've spritzed. One small read per post, in parallel.
export async function loadMySpritzes(postIds: string[]): Promise<Map<string, SpritzState>> {
  const uid = auth.currentUser?.uid;
  const result = new Map<string, SpritzState>();
  if (!uid) return result;
  const snaps = await Promise.all(
    postIds.map((id) =>
      getDoc(doc(db, "posts", id, "spritzes", uid)).catch(() => null),
    ),
  );
  snaps.forEach((snap, i) => {
    if (snap?.exists()) {
      result.set(postIds[i], { spritzed: true, emoji: snap.data().emoji ?? null });
    }
  });
  return result;
}

export async function addSpritz(postId: string, emoji: string | null) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in");
  const batch = writeBatch(db);
  batch.set(doc(db, "posts", postId, "spritzes", uid), {
    userId: uid,
    createdAt: serverTimestamp(),
    ...(emoji ? { emoji } : {}),
  });
  batch.update(doc(db, "posts", postId), { spritzCount: increment(1) });
  await batch.commit();
}

export async function removeSpritz(postId: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in");
  const batch = writeBatch(db);
  batch.delete(doc(db, "posts", postId, "spritzes", uid));
  batch.update(doc(db, "posts", postId), { spritzCount: increment(-1) });
  await batch.commit();
}

// Already spritzed, picked a different reaction from the tray.
export async function changeSpritzEmoji(postId: string, emoji: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in");
  const batch = writeBatch(db);
  batch.update(doc(db, "posts", postId, "spritzes", uid), { emoji });
  await batch.commit();
}
