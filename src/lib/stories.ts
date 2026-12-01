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
  note: string;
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
    photoURL: fragrance.photoURL || null,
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
