import { useEffect } from "react";
import { Modal, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { Text } from "../ui/Text";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { motion } from "../../constants/motion";
import { useTheme } from "../../context/ThemeContext";
import { haptics } from "../../lib/haptics";
import { QUICK_REACTIONS } from "../../services/spritz";

const TRAY_W = 5 * 44 + 16;

// The floating pill of quick reactions that opens above the Spritz button on
// long-press, with a light scrim behind it. Tapping the scrim closes it.
export function QuickReactTray({
  anchor,
  onPick,
  onClose,
}: {
  // Where the Spritz button is on screen; null hides the tray.
  anchor: { x: number; y: number; width: number } | null;
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { width: screenW } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const appear = useSharedValue(0);

  useEffect(() => {
    if (anchor) {
      appear.set(0);
      appear.set(reduceMotion ? withTiming(1, motion.reducedFade) : withSpring(1, motion.spring.soft));
    }
  }, [anchor, appear, reduceMotion]);

  const trayStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, appear.get() * 1.4),
    transform: reduceMotion
      ? []
      : [{ translateY: (1 - appear.get()) * 10 }, { scale: 0.85 + appear.get() * 0.15 }],
  }));

  if (!anchor) return null;

  // Centred over the button, kept inside the screen.
  const left = Math.min(
    Math.max(12, anchor.x + anchor.width / 2 - TRAY_W / 2),
    screenW - TRAY_W - 12,
  );
  const top = Math.max(12, anchor.y - 60);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        style={styles.scrim}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close reactions"
      />
      <Animated.View
        style={[
          styles.tray,
          { left, top, width: TRAY_W, backgroundColor: colors.card, borderColor: colors.border },
          trayStyle,
        ]}
      >
        {QUICK_REACTIONS.map((r) => (
          <Pressable
            key={r.emoji}
            onPress={() => {
              haptics.select();
              onPick(r.emoji);
            }}
            style={({ pressed }) => [styles.emojiButton, pressed && { transform: [{ scale: 1.2 }] }]}
            accessibilityRole="button"
            accessibilityLabel={r.label}
          >
            <Text style={styles.emoji}>{r.emoji}</Text>
          </Pressable>
        ))}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.25)" },
  tray: {
    position: "absolute",
    flexDirection: "row",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 28,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  emojiButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  emoji: { fontSize: 26 },
});
