import { doc, getDoc, increment, writeBatch } from "firebase/firestore";
import { useEffect, useRef, useState } from "react";
import { auth, db } from "../../firebaseConfig";

// Deterministic doc ID means "already following?" is a single getDoc instead
// of a query, and prevents duplicate follow docs for the same pair.
function followId(followerId: string, followingId: string) {
  return `${followerId}_${followingId}`;
}

export function useFollow(targetUserId: string | null) {
  const [isFollowing, setIsFollowing] = useState(false);
  const [loading, setLoading] = useState(true);
  // One write at a time, so rapid taps can't double-count.
  const inFlight = useRef(false);

  const currentUser = auth.currentUser;

  useEffect(() => {
    const check = async () => {
      if (!currentUser || !targetUserId || currentUser.uid === targetUserId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      const snap = await getDoc(
        doc(db, "follows", followId(currentUser.uid, targetUserId)),
      );
      setIsFollowing(snap.exists());
      setLoading(false);
    };
    check();
  }, [targetUserId, currentUser?.uid]);

  // Optimistic: the button flips the moment it's tapped and the write runs
  // in the background. If it fails, it flips back. Taps while a write is
  // still running are ignored. Callers can use the result to update (and
  // roll back) anything else, like a follower count.
  const toggleFollow = async (): Promise<"saved" | "failed" | "ignored"> => {
    if (!currentUser || !targetUserId || inFlight.current) return "ignored";
    inFlight.current = true;

    const wasFollowing = isFollowing;
    setIsFollowing(!wasFollowing);

    const followRef = doc(
      db,
      "follows",
      followId(currentUser.uid, targetUserId),
    );
    const meRef = doc(db, "users", currentUser.uid);
    const themRef = doc(db, "users", targetUserId);
    const delta = wasFollowing ? -1 : 1;

    try {
      const batch = writeBatch(db);
      if (wasFollowing) {
        batch.delete(followRef);
      } else {
        batch.set(followRef, {
          followerId: currentUser.uid,
          followingId: targetUserId,
          createdAt: new Date(),
        });
      }
      batch.set(meRef, { followingCount: increment(delta) }, { merge: true });
      batch.set(themRef, { followerCount: increment(delta) }, { merge: true });
      await batch.commit();
      return "saved";
    } catch (error) {
      console.error("Error toggling follow:", error);
      setIsFollowing(wasFollowing);
      return "failed";
    } finally {
      inFlight.current = false;
    }
  };

  // True while a follow/unfollow is still saving (taps are ignored then).
  const isSaving = () => inFlight.current;

  return { isFollowing, loading, toggleFollow, isSaving };
}

// Convenience for one-off unfollow from a followers/following list, where
// you don't need the full hook's "am I following them" check.
export async function unfollow(followerId: string, followingId: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "follows", `${followerId}_${followingId}`));
  batch.set(
    doc(db, "users", followerId),
    { followingCount: increment(-1) },
    { merge: true },
  );
  batch.set(
    doc(db, "users", followingId),
    { followerCount: increment(-1) },
    { merge: true },
  );
  await batch.commit();
}
