import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { ACCORD_FAMILIES } from "../constants/accords";
import { fonts } from "../constants/fonts";
import { motion } from "../constants/motion";
import { brand, ThemeColors } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { haptics } from "../lib/haptics";
import { MILESTONE_MESSAGES, MILESTONES } from "../lib/milestones";
import { playSpritz } from "../lib/sound";
import { TrailMark } from "./brand/TrailMark";
import { Halo } from "./liveliness/Halo";
import Button from "./ui/Button";
import { Text } from "./ui/Text";

// Milestone unlocked (5, 10, 25… bottles): one of the few full "reward"
// moments (see constants/motion.ts). The beats:
//   0 ms     backdrop fades, card springs up
//   250 ms   badge pops in; the number counts up from the last milestone
//            while the progress bar fills
//   ~1000 ms it lands: badge thump, two shockwave rings, a burst of scent
//            drops that drift upward, the wafted trails rise; success haptic
//            and the spritz sound (if it's on)
//   then     title, message, next milestone and the button stagger in; the
//            halo keeps breathing and the trails keep wafting while it's open
// Under Reduce Motion it's a plain fade with everything already in place.

const BADGE = 104;
const STAGE = 150;
const COUNT_START_MS = 250;
const COUNT_MS = 700;
const LAND_MS = COUNT_START_MS + COUNT_MS;

// Scent drops: a full ring plus a second, wider ring, with fixed jitter so
// it looks natural but is the same every time.
const DROPS = Array.from({ length: 22 }, (_, i) => {
  const outer = i >= 12;
  const n = outer ? 10 : 12;
  const k = outer ? i - 12 : i;
  const jitter = ((i * 37) % 10) / 10;
  return {
    angle: (k / n) * Math.PI * 2 + (outer ? Math.PI / n : 0) + (jitter - 0.5) * 0.3,
    distance: (outer ? 118 : 82) + jitter * 26,
    size: (outer ? 5 : 8) + ((i * 13) % 4) * 1.5,
    // Some drops are stretched into little streaks.
    streak: i % 4 === 1,
    delay: (i % 5) * 28,
    rise: 26 + jitter * 30,
  };
});

type Drop = (typeof DROPS)[number];

function ScentDrop({ drop, color }: { drop: Drop; color: string }) {
  const t = useSharedValue(0);

  useEffect(() => {
    t.set(
      withDelay(
        LAND_MS + drop.delay,
        withTiming(1, { duration: 1150, easing: Easing.out(Easing.cubic) }),
      ),
    );
  }, [t, drop.delay]);

  const style = useAnimatedStyle(() => {
    const p = t.get();
    // Out fast, then scent rises as it fades.
    return {
      opacity: p === 0 ? 0 : p < 0.55 ? 1 : 1 - (p - 0.55) / 0.45,
      transform: [
        { translateX: Math.cos(drop.angle) * drop.distance * p },
        { translateY: Math.sin(drop.angle) * drop.distance * p - drop.rise * p * p },
        { rotate: `${(drop.angle * 180) / Math.PI + 90}deg` },
        { scale: 1.1 - p * 0.6 },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.drop,
        {
          width: drop.size,
          height: drop.streak ? drop.size * 2.4 : drop.size,
          borderRadius: drop.size / 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

function Shockwave({ delay, color }: { delay: number; color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(delay, withTiming(1, { duration: 750, easing: Easing.out(Easing.quad) })));
  }, [t, delay]);
  const style = useAnimatedStyle(() => ({
    opacity: t.get() === 0 ? 0 : 0.9 * (1 - t.get()),
    transform: [{ scale: 0.9 + t.get() * 1.3 }],
  }));
  return <Animated.View style={[styles.wave, { borderColor: color }, style]} />;
}

// The wafted trails drifting up off the badge, on a loop.
function RisingTrails({ color }: { color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(
      withDelay(
        LAND_MS,
        withRepeat(withTiming(1, { duration: 2200, easing: Easing.out(Easing.sin) }), -1, false),
      ),
    );
  }, [t]);
  const style = useAnimatedStyle(() => {
    const p = t.get();
    return {
      opacity: p === 0 ? 0 : p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75,
      transform: [{ translateY: -BADGE / 2 - 8 - p * 46 }, { scale: 0.8 + p * 0.3 }],
    };
  });
  return (
    <Animated.View style={[styles.trails, style]} pointerEvents="none">
      <TrailMark size={40} color={color} />
    </Animated.View>
  );
}

// Counts from `from` to `to` on the JS thread (a handful of re-renders).
function useCountUp(from: number, to: number, run: boolean) {
  const [value, setValue] = useState(run ? from : to);
  useEffect(() => {
    if (!run) return;
    let frame = 0;
    let startAt = 0;
    const startTimer = setTimeout(() => {
      const tick = (now: number) => {
        if (!startAt) startAt = now;
        const p = Math.min(1, (now - startAt) / COUNT_MS);
        // Ease out so the last numbers tick slower, like a counter settling.
        const eased = 1 - Math.pow(1 - p, 3);
        setValue(Math.round(from + (to - from) * eased));
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, COUNT_START_MS);
    return () => {
      clearTimeout(startTimer);
      cancelAnimationFrame(frame);
    };
  }, [from, to, run]);
  return value;
}

// Shown over the Collection tab the first time it reaches a milestone.
export function MilestoneCelebration({
  milestone,
  onClose,
}: {
  milestone: number | null;
  onClose: () => void;
}) {
  if (milestone === null) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Celebration milestone={milestone} onClose={onClose} />
    </Modal>
  );
}

function Celebration({ milestone, onClose }: { milestone: number; onClose: () => void }) {
  const { colors, theme } = useTheme();
  const reduceMotion = useReducedMotion();
  const styles2 = createStyles(colors);

  const index = MILESTONES.indexOf(milestone);
  const previous = index > 0 ? MILESTONES[index - 1] : 0;
  const next = MILESTONES[index + 1];
  const shown = useCountUp(previous, milestone, !reduceMotion);

  const card = useSharedValue(reduceMotion ? 1 : 0);
  const badge = useSharedValue(reduceMotion ? 1 : 0);
  const thump = useSharedValue(1);
  const fill = useSharedValue(reduceMotion ? 1 : 0);
  const breath = useSharedValue(0);
  const float = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      haptics.success();
      return;
    }
    card.set(withSpring(1, motion.spring.bouncy));
    badge.set(withDelay(COUNT_START_MS - 80, withSpring(1, motion.spring.bouncy)));
    fill.set(
      withDelay(
        COUNT_START_MS,
        withTiming(1, { duration: COUNT_MS, easing: Easing.out(Easing.cubic) }),
      ),
    );
    thump.set(
      withDelay(
        LAND_MS,
        withSequence(
          withTiming(1.18, { duration: 110, easing: Easing.out(Easing.quad) }),
          withSpring(1, { damping: 7, stiffness: 260 }),
        ),
      ),
    );
    breath.set(
      withDelay(
        LAND_MS,
        withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) }), -1, true),
      ),
    );
    float.set(
      withDelay(
        LAND_MS + 400,
        withRepeat(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.sin) }), -1, true),
      ),
    );
    const landed = setTimeout(() => {
      haptics.success();
      playSpritz();
    }, LAND_MS);
    return () => clearTimeout(landed);
  }, [reduceMotion, card, badge, fill, thump, breath, float]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, card.get() * 1.6),
    transform: [{ translateY: (1 - card.get()) * 60 }, { scale: 0.88 + card.get() * 0.12 }],
  }));
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, badge.get() * 2),
    transform: [
      { translateY: -4 * float.get() },
      { scale: badge.get() * thump.get() },
      { rotate: `${(1 - Math.min(badge.get(), 1)) * -25}deg` },
    ],
  }));
  const haloStyle = useAnimatedStyle(() => ({
    opacity: badge.get() * (0.65 + 0.35 * breath.get()),
    transform: [{ scale: 0.85 + 0.2 * breath.get() + 0.15 * (thump.get() - 1) }],
  }));
  const fillStyle = useAnimatedStyle(() => ({
    width: `${fill.get() * 100}%`,
  }));

  // The fragrances' own colours plus the brand mint: a celebration of the
  // collection, not just the app.
  const dropColors = [
    brand.trailMint,
    brand.mist,
    ...ACCORD_FAMILIES.map((f) => (theme === "dark" ? f.dark : f.light)),
  ];
  const textIn = (i: number) =>
    reduceMotion ? undefined : FadeInDown.delay(LAND_MS + 80 + i * 90).springify().damping(16);

  return (
    <View style={styles.root}>
      <Animated.View
        entering={FadeIn.duration(reduceMotion ? motion.reducedFade.duration : 220)}
        style={styles.backdrop}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
      </Animated.View>

      <Animated.View
        style={[styles2.card, cardStyle]}
        accessibilityViewIsModal
        accessibilityLiveRegion="assertive"
      >
        <View style={styles.stage}>
          <Animated.View style={[styles.halo, haloStyle]} pointerEvents="none">
            <Halo size={300} color={brand.trailMint} opacity={theme === "dark" ? 0.6 : 0.45} />
          </Animated.View>
          {reduceMotion ? null : (
            <>
              <Shockwave delay={LAND_MS} color={brand.trailMint} />
              <Shockwave delay={LAND_MS + 160} color={brand.mist} />
              {DROPS.map((d, i) => (
                <ScentDrop key={i} drop={d} color={dropColors[i % dropColors.length]} />
              ))}
              <RisingTrails color={theme === "dark" ? brand.mist : brand.trailMintDeep} />
            </>
          )}
          <Animated.View style={[styles.badge, badgeStyle]}>
            <Ionicons name="flask" size={28} color={brand.onMint} />
            <Text style={styles.badgeNumber}>{shown}</Text>
          </Animated.View>
        </View>

        <Animated.View entering={textIn(0)}>
          <Text style={styles2.title} accessibilityRole="header">
            {milestone} bottles!
          </Text>
        </Animated.View>
        <Animated.View entering={textIn(1)}>
          <Text style={styles2.message}>
            {MILESTONE_MESSAGES[milestone] ?? "What a collection."}
          </Text>
        </Animated.View>

        <Animated.View entering={textIn(2)} style={styles.progressBlock}>
          <View style={[styles.track, { backgroundColor: colors.divider }]}>
            <Animated.View style={[styles.fill, fillStyle]} />
          </View>
          <Text style={[styles2.next, { color: colors.secondaryText }]}>
            {next ? `Next milestone: ${next} bottles` : "Every milestone unlocked."}
          </Text>
        </Animated.View>

        <Animated.View entering={textIn(3)} style={styles.buttonWrap}>
          <Button title="Keep collecting" onPress={onClose} glow />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.6)" },
  stage: {
    width: STAGE,
    height: STAGE,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -12,
    marginBottom: 10,
  },
  halo: { position: "absolute", width: 300, height: 300 },
  wave: {
    position: "absolute",
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    borderWidth: 3,
  },
  drop: { position: "absolute" },
  trails: { position: "absolute" },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    backgroundColor: brand.trailMint,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: brand.trailMint,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  badgeNumber: {
    color: brand.onMint,
    fontFamily: fonts.semiBold,
    fontSize: 24,
    marginTop: 1,
    fontVariant: ["tabular-nums"],
  },
  progressBlock: { alignSelf: "stretch", marginTop: 18, gap: 8 },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: brand.trailMint },
  buttonWrap: { alignSelf: "stretch", marginTop: 20 },
});

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    card: {
      width: "100%",
      maxWidth: 340,
      backgroundColor: colors.card,
      borderRadius: 24,
      borderCurve: "continuous",
      paddingHorizontal: 24,
      paddingBottom: 24,
      paddingTop: 28,
      alignItems: "center",
    },
    title: {
      fontFamily: fonts.semiBold,
      fontSize: 28,
      letterSpacing: -0.56,
      color: colors.text,
      textAlign: "center",
    },
    message: {
      fontSize: 15,
      lineHeight: 22,
      color: colors.secondaryText,
      textAlign: "center",
      marginTop: 6,
    },
    next: { fontSize: 13, textAlign: "center" },
  });
}
