import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { useSyncExternalStore } from "react";
import { auth, db } from "../../firebaseConfig";

// Whether the signed-in user still needs the welcome checklist
// (src/app/onboarding.tsx). Finished once `onboardedAt` is on their profile.
// Existing accounts don't have it either, so they see the checklist once
// too, mostly to claim a username; steps they've already done show as ticked.

export type OnboardingStatus = "unknown" | "needed" | "done";

let state: { uid: string | null; status: OnboardingStatus } = { uid: null, status: "unknown" };
const listeners = new Set<() => void>();

function set(next: typeof state) {
  state = next;
  listeners.forEach((l) => l());
}

export async function refreshOnboarding(uid: string) {
  set({ uid, status: "unknown" });
  let status: OnboardingStatus;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    status = snap.exists() && snap.data().onboardedAt ? "done" : "needed";
  } catch (error) {
    // Never lock someone out of the app because this one read failed
    // (offline, say); they'll get the checklist next launch.
    console.error("Error checking onboarding:", error);
    status = "done";
  }
  // Ignore the answer if someone else signed in meanwhile.
  if (state.uid === uid) set({ uid, status });
}

export function resetOnboarding() {
  set({ uid: null, status: "unknown" });
}

export async function completeOnboarding() {
  const user = auth.currentUser;
  if (!user) return;
  await setDoc(doc(db, "users", user.uid), { onboardedAt: serverTimestamp() }, { merge: true });
  set({ uid: user.uid, status: "done" });
}

export function useOnboardingStatus(uid: string | null | undefined): OnboardingStatus {
  const snapshot = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
  return uid && snapshot.uid === uid ? snapshot.status : "unknown";
}

// For screens outside React state (e.g. where to go after adding a bottle).
export function isOnboarding() {
  return state.uid === auth.currentUser?.uid && state.status === "needed";
}
