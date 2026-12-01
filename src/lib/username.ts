import { doc, getDoc, writeBatch } from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";

// Unique @handles. Each one is reserved by a doc at usernames/{handle}
// holding the owner's uid; the security rules only let that doc be created
// if it doesn't exist yet, so two people can never end up with the same
// handle, even if they tap "Continue" at the same moment.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;

// Handles that would look official or confusing.
const RESERVED = new Set([
  "admin",
  "administrator",
  "support",
  "help",
  "wafted",
  "wafted_app",
  "scentedroots",
  "scented_roots",
  "official",
  "moderator",
  "staff",
  "root",
  "null",
  "undefined",
]);

// Lowercase, no "@", no spaces. What the user types is shown as they type
// it, but this is what gets stored and compared.
export function normalizeUsername(raw: string) {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

// A short human message for what's wrong, or null if the format is fine.
export function usernameProblem(handle: string): string | null {
  if (handle.length < USERNAME_MIN) return `At least ${USERNAME_MIN} characters.`;
  if (handle.length > USERNAME_MAX) return `At most ${USERNAME_MAX} characters.`;
  if (!/^[a-z0-9_]+$/.test(handle)) return "Letters, numbers and underscores only.";
  if (/^_|_$/.test(handle)) return "Can't start or end with an underscore.";
  if (RESERVED.has(handle)) return "That one's reserved.";
  return null;
}

// True if nobody has it, or it's already yours.
export async function isUsernameAvailable(handle: string) {
  const snap = await getDoc(doc(db, "usernames", handle));
  return !snap.exists() || snap.data().uid === auth.currentUser?.uid;
}

// Reserves `handle` for the signed-in user and writes it to their profile in
// one batch, releasing their previous handle if they had one. Throws
// "username-taken" if someone else got there first.
export async function claimUsername(handle: string, previous?: string | null) {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  if (previous === handle) return;

  const batch = writeBatch(db);
  batch.set(doc(db, "usernames", handle), { uid: user.uid });
  batch.set(doc(db, "users", user.uid), { username: handle }, { merge: true });
  if (previous) batch.delete(doc(db, "usernames", previous));
  try {
    await batch.commit();
  } catch (error: any) {
    // The rules refuse a create on an existing doc, which is what a taken
    // handle looks like from here.
    if (error?.code === "permission-denied") throw new Error("username-taken");
    throw error;
  }
}
