import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { brand } from "../../constants/theme";

// Shared by the "Wearing today" viewer and Year in Scent.

// Runs one story's timer on the UI thread. `storyKey` changing starts the
// next one from zero; `paused` holds it (hold-to-pause, sheets, background)
// and it resumes from the same spot. `onEnd` fires when the bar fills.
export function useStoryTimer({
  storyKey,
  durationMs,
  paused,
  onEnd,
}: {
  storyKey: string;
  durationMs: number;
  paused: boolean;
  onEnd: () => void;
}) {
  const progress = useSharedValue(0);
  const lastKey = useRef<string | null>(null);
  const onEndRef = useRef(onEnd);

  useEffect(() => {
    onEndRef.current = onEnd;
  }, [onEnd]);

  useEffect(() => {
    if (lastKey.current !== storyKey) {
      lastKey.current = storyKey;
      cancelAnimation(progress);
      progress.set(0);
    }
    if (paused) {
      cancelAnimation(progress);
      return;
    }
    const from = progress.get();
    const finish = () => onEndRef.current();
    progress.set(
      withTiming(
        1,
        { duration: Math.max(0, durationMs * (1 - from)), easing: Easing.linear },
        (finished) => {
          if (finished) scheduleOnRN(finish);
        },
      ),
    );
    return () => cancelAnimation(progress);
  }, [storyKey, paused, durationMs, progress]);

  return progress;
}

// One thin bar per story; the current one fills with `progress`.
export function StoryProgressBars({
  count,
  index,
  progress,
  tone = "light",
}: {
  count: number;
  index: number;
  progress: SharedValue<number>;
  // "light" bars for dark stages, "dark" bars for pale ones.
  tone?: "light" | "dark";
}) {
  const fill = tone === "light" ? brand.white : brand.onMint;
  const track = tone === "light" ? "rgba(255,255,255,0.3)" : "rgba(17,18,20,0.18)";
  return (
    <View
      style={styles.bars}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Story ${index + 1} of ${count}`}
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.track, { backgroundColor: track }]}>
          {i < index ? (
            <View style={[styles.fill, { width: "100%", backgroundColor: fill }]} />
          ) : i === index ? (
            <Fill progress={progress} color={fill} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

function Fill({ progress, color }: { progress: SharedValue<number>; color: string }) {
  const style = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));
  return <Animated.View style={[styles.fill, { backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  bars: { flexDirection: "row", gap: 4, paddingHorizontal: 10 },
  track: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    overflow: "hidden",
  },
  fill: { height: 3, borderRadius: 2 },
});
