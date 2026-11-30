import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  FadeInDown,
  FadeOutDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radii } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";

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
  hiddenIds: ReadonlySet<string>;
};

const UndoContext = createContext<UndoContextValue | null>(null);

export function useUndoToast() {
  const ctx = useContext(UndoContext);
  if (!ctx) throw new Error("useUndoToast must be used inside UndoToastProvider");
  return ctx.showUndo;
}

export function useHiddenIds() {
  return useContext(UndoContext)?.hiddenIds ?? EMPTY;
}

const EMPTY: ReadonlySet<string> = new Set();
const DEFAULT_DURATION = 5000;

export function UndoToastProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Pending | null>(null);
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(EMPTY);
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
    <UndoContext.Provider value={{ showUndo, hiddenIds }}>
      {children}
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

function Toast({
  message,
  durationMs,
  onUndo,
}: {
  message: string;
  durationMs: number;
  onUndo: () => void;
}) {
  const { colors, theme } = useTheme();
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(1);

  useEffect(() => {
    progress.set(withTiming(0, { duration: durationMs, easing: Easing.linear }));
    return () => cancelAnimation(progress);
  }, [durationMs, progress]);

  const barStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: progress.get() }],
  }));

  // Always dark, so it reads as a system message on top of either theme.
  const bg = theme === "dark" ? "#F6F0E8" : "#1C1714";
  const fg = theme === "dark" ? "#1C1714" : "#F6F0E8";

  return (
    <Animated.View
      entering={FadeInDown.duration(200)}
      exiting={FadeOutDown.duration(160)}
      // Sits above the tab bar.
      style={[styles.wrap, { bottom: insets.bottom + 64 }]}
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
          <Text style={[styles.undoText, { color: colors.accent }]}>Undo</Text>
        </Pressable>
        <Animated.View
          style={[styles.bar, { backgroundColor: colors.accent }, barStyle]}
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
