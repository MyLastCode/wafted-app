import type * as GoogleSignInModule from "@react-native-google-signin/google-signin";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import {
  AuthCredential,
  GoogleAuthProvider,
  OAuthProvider,
  reauthenticateWithCredential,
  signInWithCredential,
  signOut,
  updateProfile,
  User,
} from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { Platform, TurboModuleRegistry } from "react-native";
import { auth, db, functions } from "../../firebaseConfig";

// Thrown when the person closes the Google/Apple sheet. Callers should
// treat it as "do nothing", not as an error to show.
export class SignInCancelled extends Error {
  constructor() {
    super("Sign-in cancelled");
  }
}

export type SocialProvider = "google" | "apple";

// Google Sign-In is a native module, so it's only in development and store
// builds (not Expo Go, and not builds made before it was installed). It's
// loaded on first use instead of at import, so a missing module only breaks
// the Google button, not every screen that imports this file.
let googleModule: typeof GoogleSignInModule | null | undefined;
function loadGoogle(): typeof GoogleSignInModule | null {
  if (googleModule === undefined) {
    // Check for the native side first: loading the library without it
    // throws, and in development that shows a red error even when caught.
    // `get` (unlike the library's `getEnforcing`) just returns null.
    // (Web has no TurboModuleRegistry and no native Google Sign-In.)
    if (
      Platform.OS === "web" ||
      typeof TurboModuleRegistry?.get !== "function" ||
      TurboModuleRegistry.get("RNGoogleSignin") == null
    ) {
      googleModule = null;
      return null;
    }
    try {
      // Deliberately lazy: a static import would crash at load time.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      googleModule = require("@react-native-google-signin/google-signin");
    } catch {
      googleModule = null;
    }
  }
  return googleModule ?? null;
}

export function isGoogleSignInAvailable(): boolean {
  return loadGoogle() !== null;
}

let googleConfigured = false;
function configureGoogle(): typeof GoogleSignInModule {
  const google = loadGoogle();
  if (!google) {
    throw new Error(
      "Google sign-in isn't available in this build. Install a new development build to use it.",
    );
  }
  if (googleConfigured) return google;
  google.GoogleSignin.configure({
    // The "Web client" ID from Firebase > Authentication > Google. Firebase
    // checks the ID token against it, so it's needed on both platforms.
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    // iOS has no GoogleService-Info.plist here, so pass the iOS client ID.
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  });
  googleConfigured = true;
  return google;
}

// Shows the Google account picker and returns a Firebase credential.
async function googleCredential(): Promise<AuthCredential> {
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } =
    configureGoogle();
  try {
    if (Platform.OS === "android") {
      await GoogleSignin.hasPlayServices({
        showPlayServicesUpdateDialog: true,
      });
    }
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) throw new SignInCancelled();
    const { idToken } = response.data;
    if (!idToken) throw new Error("Google didn't return an ID token.");
    return GoogleAuthProvider.credential(idToken);
  } catch (e) {
    if (
      isErrorWithCode(e) &&
      (e.code === statusCodes.SIGN_IN_CANCELLED ||
        e.code === statusCodes.IN_PROGRESS)
    ) {
      throw new SignInCancelled();
    }
    throw e;
  }
}

// Shows the Apple sheet and returns a Firebase credential plus the name
// Apple shares (only on the very first sign-in).
async function appleCredential(): Promise<{
  credential: AuthCredential;
  fullName: string | null;
  authorizationCode: string | null;
}> {
  // Firebase needs the raw nonce; Apple gets its SHA-256 hash. This ties
  // the token to this one request so it can't be replayed.
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    rawNonce,
  );
  try {
    const result = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
    if (!result.identityToken) {
      throw new Error("Apple didn't return an identity token.");
    }
    const credential = new OAuthProvider("apple.com").credential({
      idToken: result.identityToken,
      rawNonce,
    });
    const fullName = result.fullName
      ? AppleAuthentication.formatFullName(result.fullName).trim() || null
      : null;
    return {
      credential,
      fullName,
      authorizationCode: result.authorizationCode,
    };
  } catch (e) {
    if ((e as { code?: string })?.code === "ERR_REQUEST_CANCELED") {
      throw new SignInCancelled();
    }
    throw e;
  }
}

// First time someone signs in with Google/Apple there's no profile doc yet
// (email sign-up creates it in signup.tsx). Tapping "Continue" counts as
// accepting the terms, which the buttons say right underneath.
async function ensureProfile(user: User, fallbackName: string | null) {
  const ref = doc(db, "users", user.uid);
  if ((await getDoc(ref)).exists()) return;

  const displayName = user.displayName || fallbackName || "";
  if (!user.displayName && displayName) {
    await updateProfile(user, { displayName });
  }
  await setDoc(
    ref,
    {
      email: user.email,
      displayName,
      bio: "",
      photoURL: user.photoURL ?? null,
      termsAcceptedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

export async function signInWithProvider(provider: SocialProvider) {
  let credential: AuthCredential;
  let fullName: string | null = null;
  if (provider === "google") {
    credential = await googleCredential();
  } else {
    ({ credential, fullName } = await appleCredential());
  }
  const { user } = await signInWithCredential(auth, credential);
  await ensureProfile(user, fullName);
}

// Which way this account signs in. Accounts can have several; a password
// wins because that's what the delete screen asks for by default.
export function primaryProvider(
  user: User,
): "password" | SocialProvider | null {
  const ids = user.providerData.map((p) => p.providerId);
  if (ids.includes("password")) return "password";
  if (ids.includes("google.com")) return "google";
  if (ids.includes("apple.com")) return "apple";
  return null;
}

// Firebase wants a fresh sign-in before sensitive actions like deleting
// the account; for social accounts that means going through the sheet again.
// For Apple this returns the one-time authorization code, which the
// revokeAppleToken function needs (it expires after about 5 minutes).
export async function reauthenticateWithProvider(
  user: User,
  provider: SocialProvider,
): Promise<{ appleAuthorizationCode: string | null }> {
  if (provider === "google") {
    await reauthenticateWithCredential(user, await googleCredential());
    return { appleAuthorizationCode: null };
  }
  const { credential, authorizationCode } = await appleCredential();
  await reauthenticateWithCredential(user, credential);
  return { appleAuthorizationCode: authorizationCode };
}

// Apple requires apps to revoke the user's Apple tokens when the account is
// deleted. Done by a Cloud Function because it needs the Apple private key.
export async function revokeAppleToken(authorizationCode: string) {
  const call = httpsCallable<{ authorizationCode: string }, { revoked: boolean }>(
    functions,
    "revokeAppleToken",
  );
  await call({ authorizationCode });
}

// Signs out of Firebase and forgets the Google account on this device, so
// the account picker shows again next time.
export async function signOutEverywhere() {
  if (
    auth.currentUser?.providerData.some((p) => p.providerId === "google.com")
  ) {
    // Nothing to forget if Google Sign-In isn't in this build.
    if (isGoogleSignInAvailable()) {
      await configureGoogle().GoogleSignin.signOut().catch(() => {});
    }
  }
  await signOut(auth);
}
