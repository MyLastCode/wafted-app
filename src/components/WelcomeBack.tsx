import { signOut } from "firebase/auth";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth } from "../../firebaseConfig";
import { fonts } from "../constants/fonts";
import { brand } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { signOutEverywhere } from "../lib/socialAuth";
import { loadWelcomeStats, WelcomeStats } from "../lib/welcomeStats";
import { Logo } from "./brand/Logo";
import { Halo } from "./liveliness/Halo";
import RemoteImage from "./RemoteImage";
import { THERMAL_AMBIENT } from "./topo/thermal";
import { TopoBackground } from "./topo/TopoBackground";
import { useErrorToast } from "./UndoToast";
import { Text } from "./ui/Text";

// Figma "Welcome Back": shown on launch when a saved session is being
// restored, instead of the plain splash. Confirms the session, loads a few
// numbers, then gets out of the way (the Feed is already underneath).
// Slower than ~4 s, or a session that fails → sign out, back to Login with an
// error toast.

const TIMEOUT_MS = 4000;
// Long enough to read the name and see the ring close, short enough not to
// feel like a loading screen.
const MIN_VISIBLE_MS = 1400;
const DONE_HOLD_MS = 650;
const RING = 132;
const AVATAR = 112;
const HALO = 300;

type Phase = "loading" | "done";

export function WelcomeBack({ onDone }: { onDone: () => void }) {
  const { colors, theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const showError = useErrorToast();
  const [phase, setPhase] = useState<Phase>("loading");
  const [stats, setStats] = useState<WelcomeStats | null>(null);
  const finished = useRef(false);

  const user = auth.currentUser;
  const name =
    stats?.displayName || user?.displayName || user?.email?.split("@")[0] || "";
  const photoURL = stats?.photoURL ?? user?.photoURL ?? null;

  useEffect(() => {
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Session restore timed out")), TIMEOUT_MS);
    });

    Promise.race([loadWelcomeStats(), timeout])
      .then(async (s) => {
        if (finished.current) return;
        setStats(s);
        setPhase("done");
        const wait = Math.max(MIN_VISIBLE_MS - (Date.now() - started), 0) + DONE_HOLD_MS;
        await new Promise((r) => setTimeout(r, wait));
        if (finished.current) return;
        finished.current = true;
        onDone();
      })
      .catch(async (e) => {
        if (finished.current) return;
        finished.current = true;
        console.error("Welcome Back: couldn't restore session:", e);
        showError("Couldn't sign you in. Please log in again.");
        await signOutEverywhere().catch(() => signOut(auth).catch(() => {}));
        onDone();
      })
      .finally(() => clearTimeout(timer));

    return () => clearTimeout(timer);
    // Runs once per launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchAccount = async () => {
    if (finished.current) return;
    finished.current = true;
    await signOutEverywhere().catch(() => signOut(auth).catch(() => {}));
    onDone();
  };

  const enter = (i: number) =>
    reduceMotion ? undefined : FadeInDown.delay(80 + i * 70).duration(380);
  const track = theme === "dark" ? "rgba(255,255,255,0.10)" : "rgba(17,18,20,0.10)";

  return (
    <Animated.View
      exiting={FadeOut.duration(320)}
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 12,
        },
      ]}
      accessibilityViewIsModal
    >
      {/* The login's thermal glows, blurred and full-screen: heat drifting in
          from the corners while the centre stays calm for the text. */}
      <Animated.View
        entering={reduceMotion ? undefined : FadeIn.duration(700)}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <TopoBackground
          width={width}
          height={height}
          palette={THERMAL_AMBIENT[theme]}
          intensity={1}
          lines={false}
        />
      </Animated.View>
      <Logo variant="lockup" size={24} wordmarkColor={colors.text} style={styles.lockup} />

      <View style={styles.center}>
        <Animated.View entering={enter(0)} style={styles.ringWrap}>
          <BreathingHalo done={phase === "done"} />
          <ProgressRing done={phase === "done"} trackColor={track} />
          {photoURL ? (
            <RemoteImage
              uri={photoURL}
              style={styles.avatar}
              accessibilityLabel={name ? `${name}'s photo` : undefined}
            />
          ) : (
            <View style={[styles.avatar, styles.initialAvatar]}>
              <Text style={styles.initial}>{(name || "?").trim().charAt(0).toUpperCase()}</Text>
            </View>
          )}
        </Animated.View>

        <Animated.View entering={enter(1)} style={styles.greeting}>
          <Text style={[styles.welcome, { color: colors.secondaryText }]}>Welcome back,</Text>
          <Text
            style={[styles.name, { color: colors.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            accessibilityRole="header"
          >
            {name}
          </Text>
        </Animated.View>

        <Animated.View
          entering={enter(2)}
          style={styles.status}
          accessibilityLiveRegion="polite"
        >
          <PulseDot active={phase === "loading"} />
          <Text style={[styles.statusText, { color: colors.secondaryText }]}>
            {phase === "loading" ? "Signing you in…" : "You're in"}
          </Text>
        </Animated.View>

        <Animated.View
          entering={enter(3)}
          style={[styles.card, { backgroundColor: colors.card }]}
        >
          <Stat value={stats?.fragranceCount} label="Fragrances" />
          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <Stat value={stats?.newReactions} label="New reactions" accent />
          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <Stat value={stats?.wearStreak} label="Day streak" />
        </Animated.View>
      </View>

      <Text
        style={[styles.switch, { color: colors.secondaryText }]}
        onPress={switchAccount}
        accessibilityRole="button"
        accessibilityLabel="Not you? Switch account"
        suppressHighlighting
      >
        Not you?{" "}
        <Text style={[styles.switchAction, { color: colors.accentText }]}>Switch account</Text>
      </Text>
    </Animated.View>
  );
}

function Stat({
  value,
  label,
  accent = false,
}: {
  value: number | null | undefined;
  label: string;
  accent?: boolean;
}) {
  const { colors } = useTheme();
  const loaded = value !== undefined;
  return (
    <View
      style={styles.stat}
      accessible
      accessibilityLabel={`${label}: ${loaded && value !== null ? value : "loading"}`}
    >
      {/* Re-keyed so the number fades in when it arrives. */}
      <Animated.View key={loaded ? "v" : "p"} entering={loaded ? FadeIn.duration(260) : undefined}>
        <Text
          style={[
            styles.statValue,
            { color: accent && value ? colors.accentText : colors.text },
            !loaded && { color: colors.tertiaryText },
          ]}
        >
          {loaded && value !== null ? value : "—"}
        </Text>
      </Animated.View>
      <Text style={[styles.statLabel, { color: colors.secondaryText }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

// Mint light pooling behind the avatar: breathes while signing in, then
// blooms once when the session is confirmed.
function BreathingHalo({ done }: { done: boolean }) {
  const { theme } = useTheme();
  const reduceMotion = useReducedMotion();
  const breath = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      breath.set(done ? 1 : 0.5);
      return;
    }
    if (done) {
      breath.set(withTiming(1.6, { duration: 520, easing: Easing.out(Easing.cubic) }));
      return () => cancelAnimation(breath);
    }
    breath.set(
      withRepeat(
        withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(breath);
  }, [reduceMotion, done, breath]);

  const style = useAnimatedStyle(() => ({
    opacity: 0.55 + 0.45 * Math.min(breath.get(), 1),
    transform: [{ scale: 0.88 + 0.16 * breath.get() }],
  }));

  return (
    <Animated.View style={[styles.halo, style]} pointerEvents="none">
      <Halo
        size={HALO}
        color={theme === "dark" ? brand.trailMint : brand.mist}
        opacity={theme === "dark" ? 0.55 : 0.7}
      />
    </Animated.View>
  );
}

// Trail Mint arc spinning on a faint track; closes into a full ring once
// the session is confirmed.
function ProgressRing({ done, trackColor }: { done: boolean; trackColor: string }) {
  const reduceMotion = useReducedMotion();
  const spin = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || done) {
      cancelAnimation(spin);
      return;
    }
    spin.set(withRepeat(withTiming(360, { duration: 1100, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(spin);
  }, [reduceMotion, done, spin]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.get()}deg` }],
  }));

  return (
    <>
      <View style={[styles.ring, { borderColor: trackColor }]} />
      <Animated.View
        style={[
          styles.ring,
          done
            ? { borderColor: brand.trailMint }
            : {
                borderColor: "transparent",
                borderTopColor: brand.trailMint,
                borderRightColor: reduceMotion ? brand.trailMint : "transparent",
              },
          spinStyle,
        ]}
      />
    </>
  );
}

function PulseDot({ active }: { active: boolean }) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion || !active) {
      cancelAnimation(pulse);
      pulse.set(1);
      return;
    }
    pulse.set(
      withRepeat(
        withSequence(
          withTiming(0.35, { duration: 600, easing: Easing.inOut(Easing.quad) }),
          withTiming(1, { duration: 600, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(pulse);
  }, [reduceMotion, active, pulse]);

  const style = useAnimatedStyle(() => ({
    opacity: pulse.get(),
    transform: [{ scale: 0.8 + 0.2 * pulse.get() }],
  }));

  return <Animated.View style={[styles.dot, style]} />;
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    zIndex: 10,
    paddingHorizontal: 24,
    alignItems: "center",
  },
  lockup: { alignSelf: "center" },
  center: { flex: 1, width: "100%", alignItems: "center", justifyContent: "center", gap: 22 },
  ringWrap: { width: RING, height: RING, alignItems: "center", justifyContent: "center" },
  ring: {
    position: "absolute",
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderWidth: 4,
  },
  halo: { position: "absolute", width: HALO, height: HALO },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2 },
  initialAvatar: {
    backgroundColor: brand.trailMint,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { color: brand.onMint, fontFamily: fonts.semiBold, fontSize: 44 },
  greeting: { alignItems: "center", gap: 2, width: "100%" },
  welcome: { fontSize: 17 },
  name: { fontFamily: fonts.semiBold, fontSize: 36, lineHeight: 42, letterSpacing: -0.72 },
  status: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: brand.trailMint },
  statusText: { fontSize: 14 },
  card: {
    flexDirection: "row",
    alignSelf: "stretch",
    borderRadius: 16,
    borderCurve: "continuous",
    paddingVertical: 18,
    marginTop: 6,
  },
  stat: { flex: 1, alignItems: "center", gap: 4, paddingHorizontal: 4 },
  statValue: { fontFamily: fonts.semiBold, fontSize: 22 },
  statLabel: { fontSize: 13 },
  divider: { width: StyleSheet.hairlineWidth, alignSelf: "stretch" },
  switch: { fontSize: 14, paddingVertical: 14, textAlign: "center" },
  switchAction: { fontWeight: "500" },
});
