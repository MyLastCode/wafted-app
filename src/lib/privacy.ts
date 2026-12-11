import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";

// Private accounts.
//
// users/{uid}.private is the setting. Every post, story and personal bottle
// carries a copy (`private: true|false`) so the security rules can hide a
// private account's content from anyone who isn't an approved follower,
// and so shared lists (Feed, Discover, stories) can ask for
// `private == false`. Following a private account sends a request
// (followRequests/{requester}_{target}) that the owner approves or declines.

// ---------- my setting ----------

let cached: { uid: string; private: boolean } | null = null;

// Whether the signed-in user's account is private. New content must carry
// this (the rules refuse a post whose flag doesn't match the profile).
export async function getMyPrivacy(): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  if (!uid) return false;
  if (cached?.uid === uid) return cached.private;
  const snap = await getDoc(doc(db, "users", uid));
  const value = snap.exists() && snap.data().private === true;
  cached = { uid, private: value };
  return value;
}

export function clearPrivacyCache() {
  cached = null;
}

const CONTENT = ["posts", "stories", "fragrances"] as const;

// Sets `private` on every post, story and bottle you own that doesn't
// already match. Batches of 400 (Firestore's limit is 500 writes).
async function remarkMyContent(uid: string, value: boolean) {
  for (const name of CONTENT) {
    const snap = await getDocs(query(collection(db, name), where("userId", "==", uid)));
    const stale = snap.docs.filter((d) => d.data().private !== value);
    for (let i = 0; i < stale.length; i += 400) {
      const batch = writeBatch(db);
      stale.slice(i, i + 400).forEach((d) => batch.update(d.ref, { private: value }));
      await batch.commit();
    }
  }
}

// Switch the account between public and private. The profile changes
// first (the rules check new content against it), then your existing
// content is re-marked. Going public approves everyone who was waiting.
export async function setAccountPrivacy(value: boolean) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in");
  await setDoc(doc(db, "users", uid), { private: value }, { merge: true });
  cached = { uid, private: value };
  await remarkMyContent(uid, value);
  if (!value) {
    const pending = await loadIncomingRequests();
    for (const r of pending) await approveRequest(r.requesterId);
  }
}

// Older posts, stories and bottles were written before the `private`
// field existed. Rules treat them as public when opened directly, but
// shared lists only show content that has the field, so each collector's
// app adds it to their own content once.
const PRIVACY_VERSION = 1;

export async function backfillMyContentPrivacy() {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const snap = await getDoc(doc(db, "users", uid));
  if (!snap.exists() || snap.data().privacyVersion === PRIVACY_VERSION) return;
  const value = snap.data().private === true;
  await remarkMyContent(uid, value);
  await setDoc(doc(db, "users", uid), { privacyVersion: PRIVACY_VERSION }, { merge: true });
}

// ---------- following ----------

export type FollowState = "none" | "requested" | "following";

const followRef = (follower: string, following: string) =>
  doc(db, "follows", `${follower}_${following}`);
const requestRef = (requester: string, target: string) =>
  doc(db, "followRequests", `${requester}_${target}`);

export async function loadFollowState(targetId: string): Promise<FollowState> {
  const uid = auth.currentUser?.uid;
  if (!uid || uid === targetId) return "none";
  const [follow, request] = await Promise.all([
    getDoc(followRef(uid, targetId)),
    getDoc(requestRef(uid, targetId)).catch(() => null),
  ]);
  if (follow.exists()) return "following";
  return request?.exists() ? "requested" : "none";
}

export async function sendFollowRequest(targetId: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in");
  await setDoc(requestRef(uid, targetId), {
    requesterId: uid,
    targetId,
    createdAt: new Date(),
  });
}

export async function cancelFollowRequest(targetId: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  await deleteDoc(requestRef(uid, targetId));
}

// IDs of everyone you follow (for the Feed and stories).
export async function loadFollowingIds(): Promise<string[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const snap = await getDocs(query(collection(db, "follows"), where("followerId", "==", uid)));
  return snap.docs.map((d) => d.data().followingId as string).filter(Boolean);
}

// ---------- requests to you ----------

export type IncomingRequest = {
  requesterId: string;
  createdAt: Date | null;
};

export async function loadIncomingRequests(): Promise<IncomingRequest[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const snap = await getDocs(query(collection(db, "followRequests"), where("targetId", "==", uid)));
  return snap.docs
    .map((d) => ({
      requesterId: d.data().requesterId as string,
      createdAt: d.data().createdAt?.toDate?.() ?? null,
    }))
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
}

// One batch: their follow, the request removed, both counts. The rules
// check all four happen together.
export async function approveRequest(requesterId: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in");
  const batch = writeBatch(db);
  batch.set(followRef(requesterId, uid), {
    followerId: requesterId,
    followingId: uid,
    createdAt: new Date(),
  });
  batch.delete(requestRef(requesterId, uid));
  batch.set(
    doc(db, "users", uid),
    { followerCount: increment(1), approvedFollower: requesterId },
    { merge: true },
  );
  batch.set(doc(db, "users", requesterId), { followingCount: increment(1) }, { merge: true });
  await batch.commit();
}

export async function declineRequest(requesterId: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  await deleteDoc(requestRef(requesterId, uid));
}
