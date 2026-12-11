import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  QueryConstraint,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";
import { loadBlockedIds } from "./moderation";
import { loadFollowingIds } from "./privacy";

// "Wearing today" stories: a collector shares the fragrance they're wearing,
// and it shows at the top of the Feed for 24 hours, like an Instagram story.

export const STORY_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const STORY_NOTE_MAX = 150;

export type Story = {
  id: string;
  userId: string;
  displayName: string;
  userPhotoURL: string | null;
  fragranceId: string;
  fragranceName: string;
  brand: string;
  photoURL: string | null;
  // The wearer took their own photo (vs. the bottle's photo or none).
  customPhoto: boolean;
  // Copied from the bottle so the viewer can paint its aura without a read.
  // Empty on stories shared before this was added.
  accords: string[];
  notes: string;
  note: string;
  createdAt: Date;
};

// All of one person's stories, oldest first (the order they're played in).
export type StoryGroup = {
  userId: string;
  displayName: string;
  userPhotoURL: string | null;
  stories: Story[];
};

// The viewer screen reads the groups the Feed last loaded from here, so it
// can move on to the next person's stories without fetching again.
let cachedGroups: StoryGroup[] = [];

export function getCachedStoryGroups() {
  return cachedGroups;
}

export async function fetchStoryGroups(): Promise<StoryGroup[]> {
  const myUid = auth.currentUser?.uid;
  if (!myUid) return [];

  const since = new Date(Date.now() - STORY_LIFETIME_MS);
  // Public stories from everyone, plus yours and those of people you follow
  // (private accounts included once they've approved you). The rules refuse
  // any query that could return a story you can't see, hence the split.
  const following = await loadFollowingIds().catch(() => []);
  const authors = [myUid, ...following];
  const chunks: string[][] = [];
  for (let i = 0; i < authors.length; i += 30) chunks.push(authors.slice(i, i + 30));
  const recent = (...constraints: QueryConstraint[]) =>
    getDocs(
      query(
        collection(db, "stories"),
        ...constraints,
        where("createdAt", ">=", since),
        orderBy("createdAt", "desc"),
        limit(200),
      ),
    );
  const [publicSnap, blocked, ...chunkSnaps] = await Promise.all([
    recent(where("private", "==", false)),
    loadBlockedIds(),
    ...chunks.map((ids) =>
      recent(where("userId", "in", ids)).catch((error) => {
        console.error("Error loading followed stories:", error);
        return null;
      }),
    ),
  ]);
  const seen = new Set<string>();
  const docs = [publicSnap, ...chunkSnaps]
    .flatMap((s) => s?.docs ?? [])
    .filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)))
    .sort(
      (a, b) =>
        (b.data().createdAt?.toMillis?.() ?? Date.now()) -
        (a.data().createdAt?.toMillis?.() ?? Date.now()),
    );

  // A Map keeps insertion order, so groups come out newest-activity first.
  const byUser = new Map<string, StoryGroup>();
  for (const d of docs) {
    const data = d.data();
    if (blocked.has(data.userId)) continue;
    const story: Story = {
      id: d.id,
      userId: data.userId,
      displayName: data.displayName || "Unnamed Collector",
      userPhotoURL: data.userPhotoURL ?? null,
      fragranceId: data.fragranceId ?? "",
      fragranceName: data.fragranceName || "A fragrance",
      brand: data.brand || "",
      photoURL: data.photoURL ?? null,
      customPhoto: data.customPhoto === true,
      accords: Array.isArray(data.accords) ? data.accords : [],
      notes: typeof data.notes === "string" ? data.notes : "",
      note: data.note || "",
      // A just-written story can briefly have no server time yet.
      createdAt: data.createdAt?.toDate?.() ?? new Date(),
    };
    const group = byUser.get(story.userId) ?? {
      userId: story.userId,
      displayName: story.displayName,
      userPhotoURL: story.userPhotoURL,
      stories: [],
    };
    group.stories.unshift(story); // query is newest-first; we want oldest-first
    byUser.set(story.userId, group);
  }

  // Your own stories always come first, like on Instagram.
  const groups = [...byUser.values()];
  const mine = groups.filter((g) => g.userId === myUid);
  cachedGroups = [...mine, ...groups.filter((g) => g.userId !== myUid)];
  return cachedGroups;
}

export async function shareStory(fragrance: {
  id: string;
  name: string;
  brand: string;
  photoURL?: string | null;
  accords?: string[];
  notes?: string;
  note: string;
  // Your own photo for today, instead of the bottle's.
  customPhotoURL?: string | null;
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("You're not signed in.");

  // Copy your current name/photo onto the story so the Feed doesn't need an
  // extra read per story (same approach as posts).
  const profileSnap = await getDoc(doc(db, "users", user.uid));
  const profile = profileSnap.exists() ? profileSnap.data() : {};

  await addDoc(collection(db, "stories"), {
    userId: user.uid,
    displayName: profile.displayName || "Unnamed Collector",
    userPhotoURL: profile.photoURL || null,
    fragranceId: fragrance.id,
    fragranceName: fragrance.name,
    brand: fragrance.brand,
    photoURL: fragrance.customPhotoURL || fragrance.photoURL || null,
    customPhoto: !!fragrance.customPhotoURL,
    accords: (fragrance.accords ?? []).slice(0, 8),
    notes: (fragrance.notes ?? "").slice(0, 300),
    note: fragrance.note.trim().slice(0, STORY_NOTE_MAX),
    createdAt: serverTimestamp(),
    // Private accounts' stories are only for approved followers.
    private: profile.private === true,
    // Lets you turn on automatic cleanup with a Firestore TTL policy.
    expiresAt: Timestamp.fromMillis(Date.now() + STORY_LIFETIME_MS),
  });
}

export async function deleteStory(storyId: string) {
  await deleteDoc(doc(db, "stories", storyId));
  cachedGroups = cachedGroups
    .map((g) => ({ ...g, stories: g.stories.filter((s) => s.id !== storyId) }))
    .filter((g) => g.stories.length > 0);
}

// ---------- which stories you've already watched ----------
// Saved on the device (per account) so the colored ring disappears once
// you've seen everything someone posted.

let seen: { uid: string; ids: Set<string> } | null = null;

const seenKey = (uid: string) => `seenStories:${uid}`;

export async function loadSeenStoryIds(): Promise<Set<string>> {
  const uid = auth.currentUser?.uid;
  if (!uid) return new Set();
  if (seen?.uid === uid) return seen.ids;
  try {
    const raw = await AsyncStorage.getItem(seenKey(uid));
    seen = { uid, ids: new Set(raw ? (JSON.parse(raw) as string[]) : []) };
  } catch {
    seen = { uid, ids: new Set() };
  }
  return seen.ids;
}

export async function markStorySeen(storyId: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const ids = await loadSeenStoryIds();
  if (ids.has(storyId)) return;
  ids.add(storyId);
  // Only remember the last 300, so the saved list can't grow forever.
  const trimmed = [...ids].slice(-300);
  AsyncStorage.setItem(seenKey(uid), JSON.stringify(trimmed)).catch(() => {});
}

export function hasUnseen(group: StoryGroup, seenIds: Set<string>) {
  return group.stories.some((s) => !seenIds.has(s.id));
}

// ---------- spritzes on stories ----------
// One per person at stories/{storyId}/spritzes/{uid}. Only the story's owner
// (and the person who spritzed) can read them, so there's no public count.

export type StorySpritz = {
  userId: string;
  displayName: string;
  photoURL: string | null;
  emoji: string | null;
};

export async function loadMyStorySpritz(storyId: string): Promise<StorySpritz | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const snap = await getDoc(doc(db, "stories", storyId, "spritzes", uid));
  return snap.exists() ? toSpritz(snap.data()) : null;
}

export async function spritzStory(storyId: string, emoji: string | null) {
  const user = auth.currentUser;
  if (!user) throw new Error("You're not signed in.");
  const profileSnap = await getDoc(doc(db, "users", user.uid));
  const profile = profileSnap.exists() ? profileSnap.data() : {};
  await setDoc(doc(db, "stories", storyId, "spritzes", user.uid), {
    userId: user.uid,
    displayName: profile.displayName || "A collector",
    photoURL: profile.photoURL || null,
    createdAt: serverTimestamp(),
    ...(emoji ? { emoji } : {}),
  });
}

export async function unspritzStory(storyId: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  await deleteDoc(doc(db, "stories", storyId, "spritzes", uid));
}

// Owner only: who spritzed this story, newest first.
export async function loadStorySpritzes(storyId: string): Promise<StorySpritz[]> {
  const snap = await getDocs(
    query(collection(db, "stories", storyId, "spritzes"), orderBy("createdAt", "desc"), limit(50)),
  );
  return snap.docs.map((d) => toSpritz(d.data()));
}

function toSpritz(data: Record<string, unknown>): StorySpritz {
  return {
    userId: String(data.userId ?? ""),
    displayName: typeof data.displayName === "string" ? data.displayName : "A collector",
    photoURL: typeof data.photoURL === "string" ? data.photoURL : null,
    emoji: typeof data.emoji === "string" ? data.emoji : null,
  };
}

// Accord families for an older story that didn't copy them: read the bottle.
const familySourceCache = new Map<string, { accords: string[]; notes: string }>();

export async function storyScentSource(story: Story): Promise<{ accords: string[]; notes: string }> {
  if (story.accords.length || story.notes) return { accords: story.accords, notes: story.notes };
  const hit = familySourceCache.get(story.fragranceId);
  if (hit) return hit;
  let source = { accords: [] as string[], notes: "" };
  if (story.fragranceId) {
    try {
      const snap = await getDoc(doc(db, "fragrances", story.fragranceId));
      const data = snap.exists() ? snap.data() : {};
      source = {
        accords: Array.isArray(data.accords) ? data.accords : [],
        notes: typeof data.notes === "string" ? data.notes : "",
      };
    } catch {
      // A bottle you can't read (private, deleted): plain aura.
    }
  }
  familySourceCache.set(story.fragranceId, source);
  return source;
}
