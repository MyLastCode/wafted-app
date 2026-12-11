import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
  where,
} from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";
import { loadFollowingIds } from "../lib/privacy";

export type Post = {
  id: string;
  userId: string;
  displayName: string;
  userPhotoURL: string | null;
  caption: string;
  description: string;
  photoURLs: string[];
  commentCount?: number;
  spritzCount?: number;
  createdAt: { toDate: () => Date } | null;
};

const PAGE_SIZE = 50;

let cachedPosts: Post[] | null = null;

export function getCachedPosts() {
  return cachedPosts;
}

export function clearFeedCache() {
  cachedPosts = null;
}

// Firestore allows up to 30 values in an `in` filter.
const IN_LIMIT = 30;

// Everyone's public posts, plus your own and those of people you follow
// (which includes private accounts that approved you), newest first.
// Rules refuse any query that could return a post you can't see, so the
// shared part asks for `private == false` and the rest is scoped by author.
export async function fetchFeed() {
  const uid = auth.currentUser?.uid;
  const following = uid ? await loadFollowingIds().catch(() => []) : [];
  const authors = uid ? [uid, ...following] : [];
  const chunks: string[][] = [];
  for (let i = 0; i < authors.length; i += IN_LIMIT) chunks.push(authors.slice(i, i + IN_LIMIT));

  const snaps = await Promise.all([
    getDocs(
      query(
        collection(db, "posts"),
        where("private", "==", false),
        orderBy("createdAt", "desc"),
        limit(PAGE_SIZE),
      ),
    ),
    ...chunks.map((ids) =>
      getDocs(
        query(
          collection(db, "posts"),
          where("userId", "in", ids),
          orderBy("createdAt", "desc"),
          limit(PAGE_SIZE),
        ),
        // A follow that ended a moment ago makes the rules refuse this
        // chunk; skip it rather than lose the whole Feed.
      ).catch((error) => {
        console.error("Error loading followed posts:", error);
        return null;
      }),
    ),
  ]);

  const byId = new Map<string, QueryDocumentSnapshot>();
  snaps.forEach((snap) => snap?.docs.forEach((d) => byId.set(d.id, d)));
  const time = (d: QueryDocumentSnapshot) => {
    const c = d.data().createdAt;
    return c?.toMillis?.() ?? (c instanceof Date ? c.getTime() : 0);
  };
  cachedPosts = [...byId.values()]
    .sort((a, b) => time(b) - time(a))
    .slice(0, PAGE_SIZE)
    .map((d) => ({ id: d.id, ...d.data() })) as Post[];
  return cachedPosts;
}
