import { useFonts } from "expo-font";
import { Href, Stack, usePathname, useRouter, useSegments } from "expo-router";
import * as NativeSplash from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { onAuthStateChanged, User } from "firebase/auth";
import { useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { auth } from "../../firebaseConfig";
import { SettingsButton } from "../components/SettingsButton";
import SplashScreen from "../components/SplashScreen";
import { WelcomeBack } from "../components/WelcomeBack";
import { AddRewardProvider } from "../components/liveliness/AddReward";
import { UndoToastProvider } from "../components/UndoToast";
import { fontAssets, fonts } from "../constants/fonts";
import { ThemeProvider, useTheme } from "../context/ThemeContext";
import { clearBlockedCache } from "../lib/moderation";
import { refreshOnboarding, resetOnboarding, useOnboardingStatus } from "../lib/onboarding";
import { backfillMyContentPrivacy, clearPrivacyCache } from "../lib/privacy";
import { clearActivity, isSessionExpired, markActive } from "../lib/sessionActivity";
import { signOutEverywhere } from "../lib/socialAuth";
import { loadCatalog } from "../services/catalogCache";
import { clearCollectionCache } from "../services/collectionCache";
import { clearFeedCache, fetchFeed } from "../services/feedCache";

NativeSplash.preventAutoHideAsync();
NativeSplash.setOptions({ fade: true, duration: 250 });

// Screens a signed-out user is allowed to see. Signed-in users are sent on
// to the Feed from these.
const PUBLIC_ROUTES = new Set(["login", "signup", "terms", "forgot-password"]);
// Opened from the password-reset email; usable whether or not anyone is
// signed in on this device, so the auth redirects leave it alone.
const OPEN_ROUTES = new Set(["reset-password"]);
// Shared profile links (src/app/u/[id].tsx). If one is opened before the
// person has signed in, it's remembered and opened once they have.
const RESUMABLE_ROUTES = new Set(["u", "user"]);
// Screens a new user can reach while the welcome checklist is unfinished:
// the checklist itself, and the add-a-fragrance flow its last step opens.
const ONBOARDING_ROUTES = new Set([
  "onboarding",
  "catalog-search",
  "add-from-catalog",
  "add-fragrance",
  "terms",
]);

// A profile opened from a link still gets a back button to the tabs.
export const unstable_settings = { anchor: "(tabs)" };

function RootLayoutNav() {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const router = useRouter();
  const segments = useSegments();
  const pathname = usePathname();
  const pendingLink = useRef<string | null>(null);
  const { theme, colors } = useTheme();
  const onboarding = useOnboardingStatus(user?.uid);
  // Welcome Back covers launches that restore a saved session; a fresh
  // sign-in from the Login screen goes straight on.
  const firstAuthEvent = useRef(true);
  const [welcome, setWelcome] = useState<"off" | "loading" | "finished">("off");

  const [fontsLoaded] = useFonts(fontAssets);

  useEffect(() => {
    return onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        // Saved session from a previous launch: only keep it if the app was
        // opened in the last 30 days. Signing out fires this listener again
        // with null, which takes the user to the login screen.
        if (await isSessionExpired()) {
          try {
            await signOutEverywhere();
            return;
          } catch (e) {
            // Don't leave the app stuck on the splash screen; let them in.
            console.error("Inactivity sign-out failed:", e);
          }
        }
        markActive();
      } else {
        clearActivity();
      }
      if (firstAuthEvent.current) {
        firstAuthEvent.current = false;
        if (firebaseUser?.emailVerified) setWelcome("loading");
      }
      setUser(firebaseUser);
      if (firebaseUser) {
        refreshOnboarding(firebaseUser.uid);
        // Once per account: give older posts/stories/bottles their privacy
        // field so they appear in shared lists again.
        backfillMyContentPrivacy().catch((e) => console.error("Privacy backfill failed:", e));
        fetchFeed().catch(() => {});
        // Warm up the catalog so Catalog Search opens instantly.
        loadCatalog().catch(() => {});
      } else {
        // Signed out or account deleted: drop everything cached in memory
        // so the next person to sign in on this device never sees it.
        clearFeedCache();
        clearCollectionCache();
        clearBlockedCache();
        resetOnboarding();
        clearPrivacyCache();
      }
      setInitializing(false);
    });
  }, []);

  // Coming back from the background also counts as opening the app. If it sat
  // in the background past the limit, sign out instead.
  useEffect(() => {
    const sub = AppState.addEventListener("change", async (state) => {
      if (state !== "active" || !auth.currentUser) return;
      if (await isSessionExpired()) {
        signOutEverywhere().catch((e) => console.error("Inactivity sign-out failed:", e));
      } else {
        markActive();
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (initializing) return;

    const first: string = segments[0] ?? "";
    const onVerify = first === "verify-email";
    if (OPEN_ROUTES.has(first)) return;

    const signedInAndVerified = user?.emailVerified;
    if (!signedInAndVerified && RESUMABLE_ROUTES.has(first)) {
      pendingLink.current = pathname;
    }

    if (!user) {
      if (!PUBLIC_ROUTES.has(first)) router.replace("/login");
    } else if (!user.emailVerified) {
      if (!onVerify && first !== "terms") router.replace("/verify-email");
    } else if (onboarding === "unknown") {
      // Wait to find out before sending them anywhere (the splash covers this).
      return;
    } else if (onboarding === "needed") {
      if (!ONBOARDING_ROUTES.has(first)) router.replace("/onboarding");
    } else if (PUBLIC_ROUTES.has(first) || onVerify || first === "onboarding") {
      router.replace("/feed");
      const next = pendingLink.current;
      pendingLink.current = null;
      // Pushed on top of the Feed so Back still works.
      if (next) router.push(next as Href);
    }
  }, [user, initializing, onboarding, segments, pathname, router]);

  // Hand off from the native splash to the in-app one as soon as fonts are
  // ready; the in-app splash stays up until auth state is known.
  useEffect(() => {
    if (fontsLoaded) NativeSplash.hideAsync();
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  // Stays up after it finishes until we know where to send them.
  const showWelcome =
    welcome === "loading" || (welcome === "finished" && !!user && onboarding === "unknown");

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={initializing || theme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: { fontFamily: fonts.semiBold, fontSize: 20 },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: "minimal",
          contentStyle: { backgroundColor: colors.background },
          animation: "slide_from_right",
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="login"
          options={{ headerShown: false, animation: "fade" }}
        />
        <Stack.Screen name="signup" options={{ headerShown: false }} />
        <Stack.Screen name="terms" options={{ title: "Terms & Conditions" }} />
        <Stack.Screen name="verify-email" options={{ headerShown: false }} />
        <Stack.Screen
          name="onboarding"
          options={{ headerShown: false, gestureEnabled: false, animation: "fade" }}
        />
        <Stack.Screen name="follow-requests" options={{ title: "Follow Requests" }} />
        <Stack.Screen name="family/[key]" options={{ title: "" }} />
        <Stack.Screen
          name="forgot-password"
          options={{ title: "Reset Password" }}
        />
        <Stack.Screen
          name="reset-password"
          options={{ title: "Account", headerBackVisible: false }}
        />
        <Stack.Screen
          name="add-fragrance"
          options={{ title: "Add Fragrance", animation: "slide_from_bottom" }}
        />
        <Stack.Screen
          name="catalog-search"
          options={{ title: "Search Catalog" }}
        />
        <Stack.Screen
          name="add-from-catalog"
          options={{ title: "Add to Collection" }}
        />
        <Stack.Screen
          name="detail/[id]"
          options={{
            title: "Fragrance Detail",
            headerRight: () => <SettingsButton />,
          }}
        />
        <Stack.Screen name="fragrance/[id]" options={{ title: "" }} />
        <Stack.Screen name="profile" options={{ title: "My Profile" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen
          name="new-post"
          options={{ title: "New Post", animation: "slide_from_bottom" }}
        />
        <Stack.Screen name="post/[id]" options={{ title: "Post" }} />
        <Stack.Screen name="user/[id]" options={{ title: "" }} />
        <Stack.Screen
          name="u/[id]"
          options={{ headerShown: false, animation: "none" }}
        />
        <Stack.Screen name="follows/[id]" options={{ title: "" }} />
        <Stack.Screen name="blocked" options={{ title: "Blocked Collectors" }} />
        <Stack.Screen name="delete-account" options={{ title: "Delete Account" }} />
        <Stack.Screen
          name="share-story"
          options={{ title: "Wearing Today", animation: "slide_from_bottom" }}
        />
        <Stack.Screen
          name="year-in-scent"
          options={{
            headerShown: false,
            presentation: "fullScreenModal",
            animation: "fade",
          }}
        />
        <Stack.Screen
          name="story/[userId]"
          options={{
            headerShown: false,
            presentation: "fullScreenModal",
            animation: "fade",
          }}
        />
      </Stack>
      {showWelcome ? (
        <WelcomeBack onDone={() => setWelcome("finished")} />
      ) : initializing || (user?.emailVerified && onboarding === "unknown") ? (
        <SplashScreen />
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <UndoToastProvider>
        <AddRewardProvider>
          <RootLayoutNav />
        </AddRewardProvider>
      </UndoToastProvider>
    </ThemeProvider>
  );
}
