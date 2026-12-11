import { Feather } from "@expo/vector-icons";
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, View } from "react-native";
import { Text } from "./ui/Text";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeOutDown,
  useAnimatedStyle,
  withDelay,
  withSequence,
  withSpring,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { motion } from "../constants/motion";
import { brand, radii } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { MistBurst } from "./liveliness/MistBurst";

// "Deleted · Undo" instead of "Are you sure? This can't be undone."
//
// The item disappears right away, but the real delete (`onCommit`) only runs
// once the toast times out. Undo just cancels it, so nothing has to be
// rebuilt. Screens hide anything listed in `useHiddenIds()` while it's
// pending, and after it's gone for good (until the next refetch drops it).

export type UndoOptions = {
  message: string;
  // Ids to hide everywhere while the delete is pending (and after it lands).
  hideIds?: string[];
  // Runs when the toast times out, another one replaces it, or the app is
  // backgrounded. If it throws, the ids come back and `onError` runs.
  onCommit: () => Promise<void>;
  onUndo?: () => void;
  onError?: (error: unknown) => void;
  durationMs?: number;
};

type Pending = UndoOptions & { key: number };

type UndoContextValue = {
  showUndo: (options: UndoOptions) => void;
  // `detail` follows the bold message after a dot, e.g. "24 fragrances".
  showSuccess: (message: string, detail?: string) => void;
  showError: (message: string) => void;
  hiddenIds: ReadonlySet<string>;
};

const UndoContext = createContext<UndoContextValue | null>(null);

export function useUndoToast() {
  const ctx = useContext(UndoContext);
  if (!ctx) throw new Error("useUndoToast must be used inside UndoToastProvider");
  return ctx.showUndo;
}

// v3 success toast: inverted surface, mint check, auto-dismisses in 2.5 s.
export function useSuccessToast() {
  const ctx = useContext(UndoContext);
  if (!ctx) throw new Error("useSuccessToast must be used inside UndoToastProvider");
  return ctx.showSuccess;
}

// Same toast with a red alert icon, for things that went wrong in the
// background (e.g. a saved session that couldn't be restored).
export function useErrorToast() {
  const ctx = useContext(UndoContext);
  if (!ctx) throw new Error("useErrorToast must be used inside UndoToastProvider");
  return ctx.showError;
}

export function useHiddenIds() {
  return useContext(UndoContext)?.hiddenIds ?? EMPTY;
}

const EMPTY: ReadonlySet<string> = new Set();
const DEFAULT_DURATION = 5000;
const SUCCESS_DURATION = 2500;
const ERROR_DURATION = 4500;

// Figma Toast: a dark surface in both themes (near-black in light mode,
// the dark card colour in dark mode), white text, mint accent.
function inverted(theme: "light" | "dark") {
  return theme === "dark"
    ? { bg: brand.graphiteRaised, fg: brand.white, muted: brand.textMuted, accent: brand.mist }
    : { bg: brand.onMint, fg: brand.white, muted: brand.textMuted, accent: brand.mist };
}

export function UndoToastProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Pending | null>(null);
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(EMPTY);
  const [success, setSuccess] = useState<{
    key: number;
    message: string;
    detail?: string;
    tone: "success" | "error";
  } | null>(null);
  const successTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keyRef = useRef(0);

  const unhide = useCallback((ids: string[] | undefined) => {
    if (!ids?.length) return;
    setHiddenIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
  }, []);

  // Runs the pending delete for real. Its ids stay hidden afterwards.
  const commit = useCallback(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setCurrent((c) => (c?.key === pending.key ? null : c));
    pending.onCommit().catch((error) => {
      console.error("Undoable action failed:", error);
      unhide(pending.hideIds);
      pending.onError?.(error);
    });
  }, [unhide]);

  const showUndo = useCallback(
    (options: UndoOptions) => {
      // Only one toast at a time: the previous action goes through now.
      commit();
      const pending: Pending = { ...options, key: ++keyRef.current };
      pendingRef.current = pending;
      if (options.hideIds?.length) {
        setHiddenIds((prev) => new Set([...prev, ...options.hideIds!]));
      }
      setCurrent(pending);
      timerRef.current = setTimeout(commit, options.durationMs ?? DEFAULT_DURATION);
    },
    [commit],
  );

  const showNotice = useCallback(
    (tone: "success" | "error", message: string, detail?: string) => {
      if (successTimer.current) clearTimeout(successTimer.current);
      const key = ++keyRef.current;
      setSuccess({ key, message, detail, tone });
      successTimer.current = setTimeout(
        () => setSuccess((s) => (s?.key === key ? null : s)),
        tone === "error" ? ERROR_DURATION : SUCCESS_DURATION,
      );
    },
    [],
  );
  const showSuccess = useCallback(
    (message: string, detail?: string) => showNotice("success", message, detail),
    [showNotice],
  );
  const showError = useCallback((message: string) => showNotice("error", message), [showNotice]);

  const undo = useCallback(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setCurrent(null);
    unhide(pending.hideIds);
    pending.onUndo?.();
  }, [unhide]);

  // The app could be killed in the background, so finish the delete first.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") commit();
    });
    return () => sub.remove();
  }, [commit]);

  return (
    <UndoContext.Provider value={{ showUndo, showSuccess, showError, hiddenIds }}>
      {children}
      {success && !current ? (
        <SuccessToast
          key={success.key}
          message={success.message}
          detail={success.detail}
          tone={success.tone}
        />
      ) : null}
      {current ? (
        <Toast
          key={current.key}
          message={current.message}
          durationMs={current.durationMs ?? DEFAULT_DURATION}
          onUndo={undo}
        />
      ) : null}
    </UndoContext.Provider>
  );
}

function SuccessToast({
  message,
  detail,
  tone,
}: {
  message: string;
  detail?: string;
  tone: "success" | "error";
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { bg, fg, muted, accent } = inverted(theme);
  const iconColor = tone === "error" ? brand.error : accent;

  // Success: the toast springs up, then the check pops with a ripple and a
  // puff of mist. Error: a short shake instead of a celebration.
  const pop = useSharedValue(reduceMotion ? 1 : 0);
  const ripple = useSharedValue(0);
  const shake = useSharedValue(0);
  const [burst, setBurst] = useState(false);

  useEffect(() => {
    if (reduceMotion) return;
    pop.set(withDelay(140, withSpring(1, motion.spring.bouncy)));
    if (tone === "success") {
      ripple.set(withDelay(200, withTiming(1, { duration: 560, easing: Easing.out(Easing.quad) })));
      const t = setTimeout(() => setBurst(true), 200);
      return () => clearTimeout(t);
    }
    shake.set(
      withDelay(
        120,
        withSequence(
          withTiming(-6, { duration: 50 }),
          withTiming(6, { duration: 70 }),
          withTiming(-4, { duration: 60 }),
          withTiming(0, { duration: 60 }),
        ),
      ),
    );
  }, [reduceMotion, tone, pop, ripple, shake]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pop.get() }, { rotate: `${(1 - pop.get()) * -60}deg` }],
  }));
  const rippleStyle = useAnimatedStyle(() => ({
    opacity: ripple.get() === 0 ? 0 : 0.8 * (1 - ripple.get()),
    transform: [{ scale: 1 + ripple.get() * 1.4 }],
  }));
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shake.get() }],
  }));

  const entering = reduceMotion
    ? FadeIn.duration(motion.reducedFade.duration)
    : FadeInDown.springify()
        .damping(motion.spring.bouncy.damping + 2)
        .stiffness(motion.spring.bouncy.stiffness);

  return (
    <Animated.View
      entering={entering}
      exiting={FadeOutDown.duration(160)}
      style={[styles.wrap, { bottom: insets.bottom + 78 }]}
      pointerEvents="none"
    >
      <Animated.View
        style={[styles.toast, styles.successToast, { backgroundColor: bg }, shakeStyle]}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        <View style={styles.checkSlot}>
          <Animated.View style={[styles.check, styles.ripple, { borderColor: iconColor }, rippleStyle]} />
          {burst ? <MistBurst color={iconColor} direction="around" count={8} spread={18} /> : null}
          <Animated.View style={[styles.check, { backgroundColor: iconColor }, iconStyle]}>
            <Feather name={tone === "error" ? "alert-circle" : "check"} size={14} color={brand.onMint} />
          </Animated.View>
        </View>
        <Text style={[styles.message, styles.successText, { color: fg }]} numberOfLines={2}>
          {message}
          {detail ? (
            <Text style={[styles.detail, { color: muted }]}>{`  ·  ${detail}`}</Text>
          ) : null}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

function Toast({
  message,
  durationMs,
  onUndo,
}: {
  message: string;
  durationMs: number;
  onUndo: () => void;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(1);

  useEffect(() => {
    progress.set(withTiming(0, { duration: durationMs, easing: Easing.linear }));
    return () => cancelAnimation(progress);
  }, [durationMs, progress]);

  const barStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: progress.get() }],
  }));

  const { bg, fg, accent } = inverted(theme);

  return (
    <Animated.View
      entering={FadeInDown.duration(200)}
      exiting={FadeOutDown.duration(160)}
      // Sits above the tab bar.
      style={[styles.wrap, { bottom: insets.bottom + 78 }]}
      pointerEvents="box-none"
    >
      <View
        style={[styles.toast, { backgroundColor: bg }]}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        <Text style={[styles.message, { color: fg }]} numberOfLines={2}>
          {message}
        </Text>
        <Pressable
          onPress={onUndo}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Undo"
          style={({ pressed }) => [styles.undo, pressed && { opacity: 0.6 }]}
        >
          <Text style={[styles.undoText, { color: accent }]}>Undo</Text>
        </Pressable>
        <Animated.View
          style={[styles.bar, { backgroundColor: accent }, barStyle]}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16 },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 6,
    minHeight: 48,
    borderRadius: radii.lg,
    borderCurve: "continuous",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  message: { flex: 1, fontSize: 15, fontWeight: "500" },
  successToast: { paddingRight: 18, paddingVertical: 10, gap: 12, alignSelf: "center" },
  // Size to the text (not `flex: 0`: on web that becomes a 0% basis and
  // squeezes the message to its narrowest).
  successText: { flexGrow: 0, flexShrink: 1, flexBasis: "auto", fontWeight: "700" },
  detail: { fontWeight: "400" },
  checkSlot: { width: 22, height: 22, alignItems: "center", justifyContent: "center" },
  ripple: { position: "absolute", backgroundColor: "transparent", borderWidth: 2 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  undo: { paddingHorizontal: 12, paddingVertical: 8 },
  undoText: { fontSize: 15, fontWeight: "700" },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    transformOrigin: "left",
  },
});
