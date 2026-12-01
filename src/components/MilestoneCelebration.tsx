import { Ionicons } from "@expo/vector-icons";
import { useEffect } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { Text } from "./ui/Text";
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";
import { fonts } from "../constants/fonts";
import { ThemeColors } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { MILESTONE_MESSAGES } from "../lib/milestones";
import Button from "./ui/Button";

// Little "scent drops" that burst out from behind the badge.
const PARTICLES = Array.from({ length: 14 }, (_, i) => ({
  angle: (i / 14) * Math.PI * 2,
  distance: 90 + (i % 3) * 22,
  size: 8 + (i % 4) * 3,
  delay: (i % 5) * 40,
}));

function Particle({
  angle,
  distance,
  size,
  delay,
  color,
}: {
  angle: number;
  distance: number;
  size: number;
  delay: number;
  color: string;
}) {
  // A shared value lives on the UI thread, so the animation stays smooth
  // even while JavaScript is busy.
  const t = useSharedValue(0);

  useEffect(() => {
    t.set(
      withDelay(
        150 + delay,
        withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }),
      ),
    );
  }, [t, delay]);

  const style = useAnimatedStyle(() => ({
    opacity: t.get() < 0.7 ? 1 : 1 - (t.get() - 0.7) / 0.3,
    transform: [
      { translateX: Math.cos(angle) * distance * t.get() },
      { translateY: Math.sin(angle) * distance * t.get() },
      { scale: 0.4 + t.get() * 0.6 },
    ],
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

// Shown over the Collection tab the first time it reaches a milestone.
export function MilestoneCelebration({
  milestone,
  onClose,
}: {
  milestone: number | null;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (milestone === null) return;
    pulse.set(
      withDelay(
        350,
        withSequence(withSpring(1.12, { damping: 6 }), withSpring(1, { damping: 8 })),
      ),
    );
  }, [milestone, pulse]);

  const badgeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.get() }],
  }));

  if (milestone === null) return null;

  const particleColors = [colors.accent, "#E8C08A", "#F4B3C2", "#8EC3E6"];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Animated.View entering={ZoomIn.springify().damping(14)} style={styles.card}>
          {/* Swallows taps so only the backdrop or button closes it. */}
          <Pressable onPress={() => {}} style={styles.cardInner}>
          <View style={styles.burst}>
            {PARTICLES.map((p, i) => (
              <Particle key={i} {...p} color={particleColors[i % particleColors.length]} />
            ))}
            <Animated.View style={[styles.badge, badgeStyle]}>
              <Ionicons name="flask" size={30} color={colors.onAccent} />
              <Text style={styles.badgeNumber}>{milestone}</Text>
            </Animated.View>
          </View>

          <Animated.View entering={FadeIn.delay(300)} style={{ alignItems: "center" }}>
            <Text style={styles.title}>{milestone} bottles!</Text>
            <Text style={styles.message}>
              {MILESTONE_MESSAGES[milestone] ?? "What a collection."}
            </Text>
            <View style={{ alignSelf: "stretch", marginTop: 20 }}>
              <Button title="Keep collecting" onPress={onClose} />
            </View>
          </Animated.View>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
      alignItems: "center",
      justifyContent: "center",
      padding: 28,
    },
    card: {
      width: "100%",
      maxWidth: 340,
      backgroundColor: colors.card,
      borderRadius: 24,
      paddingHorizontal: 24,
      paddingBottom: 24,
      paddingTop: 36,
      alignItems: "center",
    },
    cardInner: { width: "100%", alignItems: "center" },
    burst: {
      width: 120,
      height: 120,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 18,
    },
    badge: {
      width: 104,
      height: 104,
      borderRadius: 52,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeNumber: {
      color: colors.onAccent,
      fontSize: 22,
      fontWeight: "700",
      marginTop: 2,
    },
    title: {
      fontFamily: fonts.semiBold,
      fontSize: 26,
      color: colors.text,
    },
    message: {
      fontSize: 15,
      lineHeight: 22,
      color: colors.secondaryText,
      textAlign: "center",
      marginTop: 6,
    },
  });
}
