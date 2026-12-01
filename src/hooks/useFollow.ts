import { doc, increment, writeBatch } from "firebase/firestore";
import { useEffect, useRef, useState } from "react";
import { auth, db } from "../../firebaseConfig";
import {
  cancelFollowRequest,
  FollowState,
  loadFollowState,
  sendFollowRequest,
} from "../lib/privacy";

// Deterministic doc ID means "already following?" is a single getDoc instead
// of a query, and prevents duplicate follow docs for the same pair.
function followId(followerId: string, followingId: string) {
  return `${followerId}_${followingId}`;
}

// Follow state with someone: "following", "requested" (waiting on a private
// account to approve) or "none". `targetPrivate` decides whether tapping
// Follow follows straight away or sends a request.
export function useFollow(targetUserId: string | null, targetPrivate = false) {
  const [state, setState] = useState<FollowState>("none");
  const [loading, setLoading] = useState(true);
  // One write at a time, so rapid taps can't double-count.
  const inFlight = useRef(false);

  const currentUser = auth.currentUser;

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      if (!currentUser || !targetUserId || currentUser.uid === targetUserId) {
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        const next = await loadFollowState(targetUserId);
        if (!cancelled) setState(next);
      } catch (error) {
        console.error("Error checking follow:", error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    check();
    return () => {
      cancelled = true;
    };
  }, [targetUserId, currentUser?.uid]);

  // Optimistic: the button changes the moment it's tapped and the write runs
  // in the background. If it fails, it changes back. Taps while a write is
  // still running are ignored. The result says what happened so callers can
  // adjust (and roll back) a follower count: only real follows/unfollows
  // move it, requests don't.
  const toggleFollow = async (): Promise<
    "followed" | "unfollowed" | "requested" | "cancelled" | "failed" | "ignored"
  > => {
    if (!currentUser || !targetUserId || inFlight.current) return "ignored";
    inFlight.current = true;
    const before = state;

    try {
      if (before === "requested") {
        setState("none");
        await cancelFollowRequest(targetUserId);
        return "cancelled";
      }
      if (before === "none" && targetPrivate) {
        setState("requested");
        await sendFollowRequest(targetUserId);
        return "requested";
      }

      const following = before === "following";
      setState(following ? "none" : "following");
      const delta = following ? -1 : 1;
      const batch = writeBatch(db);
      const ref = doc(db, "follows", followId(currentUser.uid, targetUserId));
      if (following) {
        batch.delete(ref);
      } else {
        batch.set(ref, {
          followerId: currentUser.uid,
          followingId: targetUserId,
          createdAt: new Date(),
        });
      }
      batch.set(doc(db, "users", currentUser.uid), { followingCount: increment(delta) }, { merge: true });
      batch.set(doc(db, "users", targetUserId), { followerCount: increment(delta) }, { merge: true });
      await batch.commit();
      return following ? "unfollowed" : "followed";
    } catch (error) {
      console.error("Error changing follow:", error);
      setState(before);
      return "failed";
    } finally {
      inFlight.current = false;
    }
  };

  // True while a follow/unfollow is still saving (taps are ignored then).
  const isSaving = () => inFlight.current;

  return {
    state,
    isFollowing: state === "following",
    loading,
    toggleFollow,
    isSaving,
  };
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
