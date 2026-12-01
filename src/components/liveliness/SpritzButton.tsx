import { useEffect, useRef, useState } from "react";
import { HostInstance, Pressable, StyleSheet, View } from "react-native";
import { AnimatedText, Text } from "../ui/Text";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { motion } from "../../constants/motion";
import { useTheme } from "../../context/ThemeContext";
import { haptics } from "../../lib/haptics";
import { playSpritz } from "../../lib/sound";
import { AtomizerIcon } from "./AtomizerIcon";
import { MistBurst } from "./MistBurst";
import { QuickReactTray } from "./QuickReactTray";

// The Spritz reaction (replaces the heart). Tap: mist sprays up, the count
// ticks +1 with a bouncy spring, a medium haptic and (if turned on) the
// spritz sound. Tap again to take it back, quietly. Long-press opens the
// quick-reaction tray.
export function SpritzButton({
  count,
  reacted,
  emoji,
  onToggle,
  onPick,
}: {
  count: number;
  reacted: boolean;
  emoji?: string | null;
  onToggle: () => void;
  onPick: (emoji: string) => void;
}) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const [burstKey, setBurstKey] = useState(0);
  const [anchor, setAnchor] = useState<{ x: number; y: number; width: number } | null>(null);
  const ref = useRef<HostInstance>(null);
  const bump = useSharedValue(1);
  const prevCount = useRef(count);

  // Bounce the number whenever it goes up.
  useEffect(() => {
    if (count > prevCount.current && !reduceMotion) {
      bump.set(withSequence(withTiming(1.25, motion.quick), withSpring(1, motion.spring.bouncy)));
    }
    prevCount.current = count;
  }, [count, bump, reduceMotion]);

  const countStyle = useAnimatedStyle(() => ({ transform: [{ scale: bump.get() }] }));

  const celebrate = () => {
    haptics.medium();
    playSpritz();
    if (!reduceMotion) setBurstKey((k) => k + 1);
  };

  const handlePress = () => {
    if (!reacted) celebrate();
    onToggle();
  };

  const openTray = () => {
    ref.current?.measureInWindow((x, y, width) => setAnchor({ x, y, width }));
  };

  const color = reacted ? colors.accentText : colors.text;
  const a11y = reacted ? `Spritzed, ${count}` : `Spritz, ${count}`;

  return (
    <>
      <Pressable
        ref={ref}
        onPress={handlePress}
        onLongPress={openTray}
        delayLongPress={400}
        hitSlop={8}
        style={({ pressed }) => [styles.button, pressed && { transform: [{ scale: 0.96 }] }]}
        accessibilityRole="button"
        accessibilityLabel={a11y}
        accessibilityHint="Long-press for more reactions"
        accessibilityState={{ selected: reacted }}
      >
        <View style={styles.iconWrap}>
          {burstKey > 0 ? (
            <View style={styles.burstOrigin} pointerEvents="none">
              <MistBurst
                key={burstKey}
                color={colors.accent}
                count={9}
                spread={30}
                direction={-60}
              />
            </View>
          ) : null}
          {reacted && emoji ? (
            <Text style={styles.emoji}>{emoji}</Text>
          ) : (
            <AtomizerIcon color={color} size={26} />
          )}
        </View>
        <AnimatedText style={[styles.count, { color }, countStyle]}>
          {count > 0 ? String(count) : "Spritz"}
        </AnimatedText>
      </Pressable>
      <QuickReactTray
        anchor={anchor}
        onClose={() => setAnchor(null)}
        onPick={(e) => {
          setAnchor(null);
          if (!reacted) celebrate();
          onPick(e);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconWrap: { width: 26, height: 26, alignItems: "center", justifyContent: "center" },
  // Nozzle is at the top-right of the icon.
  burstOrigin: { position: "absolute", top: 5, left: 15 },
  emoji: { fontSize: 18 },
  count: { fontSize: 16, fontWeight: "500", fontVariant: ["tabular-nums"] },
});
