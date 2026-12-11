import { memo, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

// 6–10 mist dots that spray out and fade over 400 ms. Mount it with a new
// `key` each time to play it again. `direction: "up"` sprays in a cone
// above the origin (Spritz); "around" bursts in a ring (tab icon).
type Dot = { dx: number; dy: number; size: number; delay: number };

// direction: "up" sprays in a cone straight up, "around" in a ring, or a
// number gives the cone's centre angle in degrees (0 = right, -90 = up).
type Direction = "up" | "around" | number;

function makeDots(count: number, direction: Direction, spread: number): Dot[] {
  return Array.from({ length: count }, (_, i) => {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const centre =
      typeof direction === "number" ? (direction * Math.PI) / 180 : -Math.PI / 2;
    const angle =
      direction === "around"
        ? t * Math.PI * 2
        : centre + (t - 0.5) * (Math.PI / 2.4);
    // Fixed pseudo-random jitter so it looks natural but stays stable.
    const jitter = 0.7 + ((i * 37) % 10) / 20;
    return {
      dx: Math.cos(angle) * spread * jitter,
      dy: Math.sin(angle) * spread * jitter,
      size: 3 + ((i * 13) % 3),
      delay: (i % 3) * 25,
    };
  });
}

function MistDot({ dot, color }: { dot: Dot; color: string }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(1, { duration: 400 - dot.delay, easing: Easing.out(Easing.cubic) }));
  }, [p, dot.delay]);
  const style = useAnimatedStyle(() => ({
    opacity: p.get() < 0.15 ? p.get() / 0.15 : 1 - (p.get() - 0.15) / 0.85,
    transform: [
      { translateX: dot.dx * p.get() },
      { translateY: dot.dy * p.get() },
      { scale: 1 - p.get() * 0.4 },
    ],
  }));
  return (
    <Animated.View
      style={[
        styles.dot,
        { width: dot.size, height: dot.size, borderRadius: dot.size / 2, backgroundColor: color },
        style,
      ]}
    />
  );
}

function MistBurstBase({
  color,
  count = 8,
  spread = 26,
  direction = "up",
}: {
  color: string;
  count?: number;
  spread?: number;
  direction?: Direction;
}) {
  const dots = makeDots(Math.max(6, Math.min(10, count)), direction, spread);
  return (
    <View pointerEvents="none" style={styles.origin}>
      {dots.map((dot, i) => (
        <MistDot key={i} dot={dot} color={color} />
      ))}
    </View>
  );
}

export const MistBurst = memo(MistBurstBase);

const styles = StyleSheet.create({
  // A zero-size point; dots fly out from here.
  origin: { width: 0, height: 0, alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute" },
});
