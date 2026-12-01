import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useRouter } from "expo-router";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../components/ui/Text";
import Animated, { FadeIn, FadeInRight, FadeOutLeft, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth, db } from "../../firebaseConfig";
import { RandomPicks } from "../components/RandomPicks";
import { SuggestedFragrances } from "../components/SuggestedFragrances";
import { TopoHero } from "../components/topo/TopoHero";
import Avatar from "../components/ui/Avatar";
import Button from "../components/ui/Button";
import TextField from "../components/ui/TextField";
import { ACCORD_FAMILIES, AccordFamily, accordColor } from "../constants/accords";
import { fonts } from "../constants/fonts";
import { radii } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { uploadImage } from "../lib/cloudinary";
import { haptics } from "../lib/haptics";
import { completeOnboarding } from "../lib/onboarding";
import { setAccountPrivacy } from "../lib/privacy";
import {
  claimUsername,
  isUsernameAvailable,
  normalizeUsername,
  USERNAME_MAX,
  usernameProblem,
} from "../lib/username";
import { fetchCollection } from "../services/collectionCache";

// The welcome checklist: four steps a new collector walks through once.
//   1. Claim a unique @username (required)
//   2. Add a profile photo (skippable)
//   3. Choose a public or private account (required)
//   4. Add a first fragrance (skippable)
// Each step saves as soon as it's done, so closing the app mid-way resumes
// at the first unfinished step.

type StepKey = "username" | "photo" | "privacy" | "fragrance";

const STEPS: { key: StepKey; label: string; title: string }[] = [
  { key: "username", label: "Username", title: "Claim your @username." },
  { key: "photo", label: "Photo", title: "Put a face to your shelf." },
  { key: "privacy", label: "Privacy", title: "Who can see your shelf?" },
  { key: "fragrance", label: "First bottle", title: "Add your first bottle." },
];

type Availability = "idle" | "checking" | "available" | "taken" | "error";

export default function OnboardingScreen() {
  const router = useRouter();
  const { colors, theme } = useTheme();
  const insets = useSafeAreaInsets();
  const user = auth.currentUser;

  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<Record<StepKey, boolean>>({
    username: false,
    photo: false,
    privacy: false,
    fragrance: false,
  });

  // Step 1
  const [savedUsername, setSavedUsername] = useState<string | null>(null);
  const [usernameInput, setUsernameInput] = useState("");
  const [displayName, setDisplayName] = useState("");
  // The latest server answer, and which handle it was for.
  const [check, setCheck] = useState<{ handle: string; result: Availability } | null>(null);
  // Step 2
  const [photoURL, setPhotoURL] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  // Step 3
  const [isPrivate, setIsPrivate] = useState<boolean | null>(null);
  // Step 4
  const [likes, setLikes] = useState<AccordFamily[]>([]);
  const [firstBottle, setFirstBottle] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);

  // Load what's already done (existing accounts, or a resumed checklist).
  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const [snap, collectionData] = await Promise.all([
          getDoc(doc(db, "users", user.uid)),
          fetchCollection().catch(() => null),
        ]);
        const data = snap.exists() ? snap.data() : {};
        const fragrances = collectionData?.fragrances ?? [];
        const next = {
          username: typeof data.username === "string" && !!data.username,
          photo: !!data.photoURL,
          privacy: typeof data.private === "boolean",
          fragrance: fragrances.length > 0,
        };
        setDone(next);
        setSavedUsername(next.username ? data.username : null);
        setUsernameInput(next.username ? data.username : "");
        setDisplayName(data.displayName || "");
        setPhotoURL(data.photoURL || null);
        setIsPrivate(next.privacy ? data.private : null);
        if (fragrances.length > 0) setFirstBottle(fragrances[0].name);
        const firstOpen = STEPS.findIndex((s) => !next[s.key]);
        setStep(firstOpen === -1 ? STEPS.length - 1 : firstOpen);
      } catch (error) {
        console.error("Error loading onboarding:", error);
      } finally {
        setLoading(false);
      }
    })();
  }, [user]);

  // Coming back from the add flow on step 4: did a bottle land?
  useFocusEffect(
    useCallback(() => {
      if (loading) return;
      fetchCollection()
        .then((c) => {
          const first = c?.fragrances[0];
          if (first) {
            setFirstBottle(first.name);
            setDone((d) => ({ ...d, fragrance: true }));
          }
        })
        .catch(() => {});
    }, [loading]),
  );

  // Live username check, debounced so it doesn't fire on every keystroke.
  const handle = normalizeUsername(usernameInput);
  const formatProblem = handle ? usernameProblem(handle) : null;
  const needsCheck = !!handle && !formatProblem && handle !== savedUsername;
  const availability: Availability =
    !handle || formatProblem
      ? "idle"
      : handle === savedUsername
        ? "available"
        : check?.handle === handle
          ? check.result
          : "checking";
  useEffect(() => {
    if (!needsCheck) return;
    let cancelled = false;
    const t = setTimeout(() => {
      isUsernameAvailable(handle)
        .then((free) => !cancelled && setCheck({ handle, result: free ? "available" : "taken" }))
        .catch(() => !cancelled && setCheck({ handle, result: "error" }));
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [handle, needsCheck]);

  const markDone = (key: StepKey) => {
    setDone((d) => ({ ...d, [key]: true }));
    haptics.select();
  };

  const goNext = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));

  const saveUsername = async () => {
    if (!user || availability !== "available") return;
    setSaving(true);
    try {
      await claimUsername(handle, savedUsername);
      await setDoc(
        doc(db, "users", user.uid),
        { displayName: displayName.trim() || handle },
        { merge: true },
      );
      setSavedUsername(handle);
      markDone("username");
      goNext();
    } catch (error: any) {
      if (error?.message === "username-taken") {
        setCheck({ handle, result: "taken" });
      } else {
        Alert.alert("Couldn't save username", error?.message ?? "Please try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  const pickPhoto = async () => {
    if (!user) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow photo access to set a profile picture.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (result.canceled) return;
    setUploading(true);
    try {
      const url = await uploadImage(result.assets[0].uri, "profile.jpg");
      await setDoc(doc(db, "users", user.uid), { photoURL: url }, { merge: true });
      setPhotoURL(url);
      markDone("photo");
    } catch (error: any) {
      Alert.alert("Upload failed", error?.message ?? "Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const savePrivacy = async () => {
    if (!user || isPrivate === null) return;
    setSaving(true);
    try {
      // Also re-marks anything they already have (existing accounts).
      await setAccountPrivacy(isPrivate);
      markDone("privacy");
      goNext();
    } catch (error: any) {
      Alert.alert("Couldn't save", error?.message ?? "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const finish = async () => {
    setSaving(true);
    try {
      await completeOnboarding();
      haptics.success();
      // The root layout sees the checklist is finished and opens the app.
    } catch (error: any) {
      Alert.alert("Couldn't finish", error?.message ?? "Please try again.");
      setSaving(false);
    }
  };

  // You can go back to any step, but only forward past finished ones.
  const canOpen = (i: number) => i <= step || STEPS.slice(0, i).every((s) => done[s.key]);
  const requiredDone = done.username && done.privacy;

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  const current = STEPS[step];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
        keyboardShouldPersistTaps="handled"
      >
        <TopoHero phrases={[current.title]} height={230} label="WELCOME TO SCENTED ROOTS" />

        {/* The checklist: four stops on a line, ticked as they're done. */}
        <View style={styles.checklist} accessibilityRole="tablist">
          <View style={[styles.rail, { backgroundColor: colors.border }]} />
          {STEPS.map((s, i) => {
            const isDone = done[s.key];
            const isCurrent = i === step;
            return (
              <Pressable
                key={s.key}
                style={styles.stop}
                disabled={!canOpen(i)}
                onPress={() => setStep(i)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isCurrent, disabled: !canOpen(i) }}
                accessibilityLabel={`Step ${i + 1} of 4, ${s.label}${isDone ? ", done" : ""}`}
              >
                <View
                  style={[
                    styles.dot,
                    {
                      backgroundColor: isDone ? colors.accent : colors.background,
                      borderColor: isDone || isCurrent ? colors.accent : colors.border,
                      borderWidth: isCurrent && !isDone ? 2.5 : 1.5,
                    },
                  ]}
                >
                  {isDone ? (
                    <Animated.View entering={ZoomIn.springify()}>
                      <Ionicons name="checkmark" size={16} color={colors.onAccent} />
                    </Animated.View>
                  ) : (
                    <Text
                      style={[
                        styles.dotNumber,
                        { color: isCurrent ? colors.accentText : colors.tertiaryText },
                      ]}
                    >
                      {i + 1}
                    </Text>
                  )}
                </View>
                <Text
                  style={[
                    styles.stopLabel,
                    {
                      color: isCurrent ? colors.text : colors.secondaryText,
                      fontWeight: isCurrent ? "700" : "500",
                    },
                  ]}
                  numberOfLines={1}
                >
                  {s.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Animated.View
          key={current.key}
          entering={FadeInRight.duration(280)}
          exiting={FadeOutLeft.duration(180)}
          style={styles.body}
        >
          {current.key === "username" ? (
            <>
              <Text style={[styles.lead, { color: colors.secondaryText }]}>
                It&apos;s how other collectors find and mention you.
              </Text>
              <TextField
                label="Username"
                value={usernameInput}
                onChangeText={(t) => setUsernameInput(t.replace(/\s/g, ""))}
                placeholder="@yourname"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username-new"
                maxLength={USERNAME_MAX + 1}
                error={
                  formatProblem ??
                  (availability === "taken" ? `@${handle} is taken. Try another.` : null)
                }
                hint={
                  availability === "checking"
                    ? "Checking…"
                    : availability === "available"
                      ? `@${handle} is yours to claim.`
                      : availability === "error"
                        ? "Couldn't check right now. Try again in a moment."
                        : "3–20 letters, numbers or underscores."
                }
              />
              {availability === "available" ? (
                <Animated.View entering={FadeIn.duration(200)} style={styles.okRow}>
                  <Ionicons name="checkmark-circle" size={16} color={colors.accentText} />
                  <Text style={[styles.okText, { color: colors.accentText }]}>Available</Text>
                </Animated.View>
              ) : null}
              <TextField
                label="Name (optional)"
                value={displayName}
                onChangeText={setDisplayName}
                placeholder={handle || "Shown on your profile"}
                hint="Shown above your @username. Leave it empty to use your username."
              />
            </>
          ) : null}

          {current.key === "photo" ? (
            <>
              <Text style={[styles.lead, { color: colors.secondaryText }]}>
                Collectors follow people they recognise. Add a photo now or later.
              </Text>
              <Pressable
                onPress={pickPhoto}
                style={({ pressed }) => [styles.avatarWrap, pressed && { transform: [{ scale: 0.96 }] }]}
                accessibilityRole="button"
                accessibilityLabel={photoURL ? "Change profile photo" : "Choose profile photo"}
              >
                {uploading ? (
                  <View style={[styles.avatarPlaceholder, { backgroundColor: colors.placeholder }]}>
                    <ActivityIndicator color={colors.accent} />
                  </View>
                ) : (
                  <Avatar name={displayName || savedUsername || ""} photoURL={photoURL} size={128} />
                )}
                <View style={[styles.cameraBadge, { backgroundColor: colors.accent, borderColor: colors.background }]}>
                  <Ionicons name="camera" size={16} color={colors.onAccent} />
                </View>
              </Pressable>
              <Button
                title={photoURL ? "Choose a different photo" : "Choose a photo"}
                variant="soft"
                onPress={pickPhoto}
                disabled={uploading}
              />
            </>
          ) : null}

          {current.key === "privacy" ? (
            <>
              <Text style={[styles.lead, { color: colors.secondaryText }]}>
                Your name, @username and photo are always visible so people can find you.
              </Text>
              {(
                [
                  {
                    value: false,
                    icon: "earth" as const,
                    title: "Public",
                    body: "Anyone on Scented Roots can see your collection, posts and stories, and follow you straight away.",
                  },
                  {
                    value: true,
                    icon: "lock-closed" as const,
                    title: "Private",
                    body: "Only followers you approve can see your collection, posts and stories. People send you a follow request first.",
                  },
                ]
              ).map((option) => {
                const selected = isPrivate === option.value;
                return (
                  <Pressable
                    key={option.title}
                    onPress={() => {
                      setIsPrivate(option.value);
                      haptics.select();
                    }}
                    style={({ pressed }) => [
                      styles.choice,
                      {
                        backgroundColor: selected ? colors.accentBackground : colors.card,
                        borderColor: selected ? colors.accent : colors.border,
                        transform: [{ scale: pressed ? 0.98 : 1 }],
                      },
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={`${option.title}. ${option.body}`}
                  >
                    <View style={[styles.choiceIcon, { backgroundColor: selected ? colors.accent : colors.placeholder }]}>
                      <Ionicons
                        name={option.icon}
                        size={20}
                        color={selected ? colors.onAccent : colors.secondaryText}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.choiceTitle, { color: colors.text }]}>{option.title}</Text>
                      <Text style={[styles.choiceBody, { color: colors.secondaryText }]}>{option.body}</Text>
                    </View>
                    <Ionicons
                      name={selected ? "radio-button-on" : "radio-button-off"}
                      size={22}
                      color={selected ? colors.accentText : colors.tertiaryText}
                    />
                  </Pressable>
                );
              })}
              <Text style={[styles.footnote, { color: colors.tertiaryText }]}>
                You can switch any time in Settings.
              </Text>
            </>
          ) : null}

          {current.key === "fragrance" ? (
            <>
              {firstBottle ? (
                <Animated.View
                  entering={ZoomIn.springify()}
                  style={[styles.successCard, { backgroundColor: colors.accentBackground, borderColor: colors.accent }]}
                >
                  <Ionicons name="checkmark-circle" size={22} color={colors.accentText} />
                  <Text style={[styles.successText, { color: colors.text }]} numberOfLines={2}>
                    <Text style={{ fontWeight: "700" }}>{firstBottle}</Text> is on your shelf.
                  </Text>
                </Animated.View>
              ) : null}

              <Text style={[styles.question, { color: colors.text }]}>What do you reach for?</Text>
              <View style={styles.chips}>
                {ACCORD_FAMILIES.map((f) => {
                  const on = likes.includes(f.key);
                  return (
                    <Pressable
                      key={f.key}
                      onPress={() => {
                        haptics.select();
                        setLikes((l) => (on ? l.filter((k) => k !== f.key) : [...l, f.key].slice(-3)));
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: on ? colors.accentBackground : colors.card,
                          borderColor: on ? colors.accent : colors.border,
                        },
                      ]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                    >
                      <View style={[styles.chipDot, { backgroundColor: accordColor(f.key, theme) }]} />
                      <Text style={[styles.chipText, { color: colors.text }]}>{f.short}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.footnote, { color: colors.tertiaryText }]}>
                Pick up to three. We&apos;ll suggest bottles to start with.
              </Text>

              {likes.length > 0 || done.fragrance ? (
                <SuggestedFragrances title="Picked for you" seedFamilies={likes} />
              ) : (
                <RandomPicks title="Or start anywhere" />
              )}

              <Button
                title="Search the catalog"
                variant="soft"
                onPress={() => router.push("/catalog-search")}
                icon={<Ionicons name="search" size={18} color={colors.accentText} />}
              />
              <Text
                style={[styles.link, { color: colors.accentText }]}
                onPress={() => router.push("/add-fragrance")}
                suppressHighlighting
              >
                Or add one that isn&apos;t in the catalog
              </Text>
            </>
          ) : null}
        </Animated.View>
      </ScrollView>

      {/* Bottom actions stay put while the step above changes. */}
      <View
        style={[
          styles.footer,
          { paddingBottom: insets.bottom + 12, backgroundColor: colors.background, borderTopColor: colors.divider },
        ]}
      >
        {current.key === "username" ? (
          <Button
            title="Continue"
            onPress={saveUsername}
            loading={saving}
            disabled={availability !== "available"}
          />
        ) : current.key === "photo" ? (
          <Button title={done.photo ? "Continue" : "Skip for now"} variant={done.photo ? "primary" : "outline"} onPress={goNext} />
        ) : current.key === "privacy" ? (
          <Button title="Continue" onPress={savePrivacy} loading={saving} disabled={isPrivate === null} />
        ) : (
          <Button
            title={done.fragrance ? "Finish" : "Skip for now"}
            variant={done.fragrance ? "primary" : "outline"}
            onPress={finish}
            loading={saving}
            disabled={!requiredDone}
          />
        )}
        {current.key === "fragrance" && !requiredDone ? (
          <Text style={[styles.footnote, { color: colors.tertiaryText, textAlign: "center" }]}>
            Finish the username and privacy steps first.
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  checklist: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingTop: 20,
  },
  // The line the four stops sit on, behind the dots.
  rail: { position: "absolute", top: 20 + 16, left: 48, right: 48, height: 1.5 },
  stop: { flex: 1, alignItems: "center", gap: 6, minHeight: 44 },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  dotNumber: { fontSize: 13, fontWeight: "700" },
  stopLabel: { fontSize: 12 },
  body: { paddingHorizontal: 20, paddingTop: 24, gap: 16 },
  lead: { fontSize: 15, lineHeight: 21 },
  okRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: -8 },
  okText: { fontSize: 13, fontWeight: "600" },
  avatarWrap: { alignSelf: "center", marginVertical: 8 },
  avatarPlaceholder: {
    width: 128,
    height: 128,
    borderRadius: 64,
    alignItems: "center",
    justifyContent: "center",
  },
  cameraBadge: {
    position: "absolute",
    right: 2,
    bottom: 2,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: radii.xl,
    borderCurve: "continuous",
    borderWidth: 1.5,
  },
  choiceIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  choiceTitle: { fontSize: 16, fontWeight: "700", marginBottom: 3 },
  choiceBody: { fontSize: 13, lineHeight: 18 },
  footnote: { fontSize: 13 },
  question: { fontFamily: fonts.semiBold, fontSize: 17 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    minHeight: 36,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  chipDot: { width: 9, height: 9, borderRadius: 5 },
  chipText: { fontSize: 14, fontWeight: "500" },
  successCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  successText: { flex: 1, fontSize: 15 },
  link: { textAlign: "center", fontSize: 14, fontWeight: "600", paddingVertical: 8 },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
