import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "../ui/Text";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { AccordFamily } from "../../constants/accords";
import { motion } from "../../constants/motion";
import { useTheme } from "../../context/ThemeContext";
import { haptics } from "../../lib/haptics";
import { playSpritz } from "../../lib/sound";
import { useSuccessToast } from "../UndoToast";
import { Aura } from "./Aura";
import { BottleSilhouette } from "./BottleSilhouette";
import { MistBurst } from "./MistBurst";

// The one fully "juiced" action: Add to Collection.
//   1. (Button press scale is on the button itself.)
//   2. The bottle's card shrinks and tilts along a curve to the Collection tab.
//   3. The tab pulses with a mint ring, a "+1" floats up and the count badge
//      pops: success haptic.
//   4. Mist bursts out of the tab icon (and the spritz sound, if it's on).
//   5. Toast: "Added to your shelf · N fragrances".
// Under Reduce Motion it's only the haptic and the toast.

type Reward = {
  key: number;
  families: AccordFamily[];
  count: number;
  name?: string;
  brand?: string;
};

const RewardContext = createContext<((r: Omit<Reward, "key">) => void) | null>(null);

export function useAddReward() {
  const ctx = useContext(RewardContext);
  if (!ctx) throw new Error("useAddReward must be used inside AddRewardProvider");
  return ctx;
}

// Collection is the third of three tabs (Discover · Feed · Collection).
const TAB_COUNT = 3;
const COLLECTION_TAB_INDEX = 2;
// The flying card (Figma: a grid BottleCard with name and house).
const CARD_W = 96;
const CARD_H = 124;

// When the current Add sequence (flight + toast) will be over. Other
// celebrations (the milestone card) wait for it instead of piling on top.
let rewardBusyUntil = 0;
const REWARD_MS = 1500;

export function waitForAddReward(): Promise<void> {
  const wait = rewardBusyUntil - Date.now();
  return wait > 0 ? new Promise((r) => setTimeout(r, wait)) : Promise.resolve();
}

function countLabel(count: number) {
  return `${count} ${count === 1 ? "fragrance" : "fragrances"}`;
}

export function AddRewardProvider({ children }: { children: ReactNode }) {
  const [reward, setReward] = useState<Reward | null>(null);
  const showSuccess = useSuccessToast();
  const reduceMotion = useReducedMotion();

  const celebrate = useCallback(
    (r: Omit<Reward, "key">) => {
      rewardBusyUntil = Date.now() + (reduceMotion ? 300 : REWARD_MS);
      if (reduceMotion) {
        haptics.success();
        showSuccess("Added to your shelf", countLabel(r.count));
        return;
      }
      setReward({ ...r, key: Date.now() });
    },
    [reduceMotion, showSuccess],
  );

  return (
    <RewardContext.Provider value={celebrate}>
      {children}
      {reward ? (
        <RewardSequence
          key={reward.key}
          reward={reward}
          onDone={() => {
            showSuccess("Added to your shelf", countLabel(reward.count));
            setReward(null);
          }}
        />
      ) : null}
    </RewardContext.Provider>
  );
}

function RewardSequence({ reward, onDone }: { reward: Reward; onDone: () => void }) {
  const { colors } = useTheme();
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [arrived, setArrived] = useState(false);

  // Start near the top of the screen (where the confirmation card was);
  // end on the Collection tab icon.
  const start = { x: W / 2, y: H * 0.3 };
  const end = {
    x: (W / TAB_COUNT) * (COLLECTION_TAB_INDEX + 0.5),
    // Tab bar is 66 + bottom inset tall; the icon pill is centred 24 pt
    // below its top edge (8 pt padding + half the 32 pt pill).
    y: H - insets.bottom - 42,
  };

  const flight = useSharedValue(0);
  const pulse = useSharedValue(0);
  const ticker = useSharedValue(0);

  const land = useCallback(() => {
    setArrived(true);
    haptics.success();
    playSpritz();
  }, []);

  useEffect(() => {
    // ≈420 ms flight on the soft spring, then the landing beats.
    flight.set(
      withSpring(1, { ...motion.spring.soft, stiffness: 240 }, (done) => {
        if (done) scheduleOnRN(land);
      }),
    );
  }, [flight, land]);

  useEffect(() => {
    if (!arrived) return;
    pulse.set(withSpring(1, motion.spring.bouncy));
    ticker.set(withTiming(1, { duration: 700 }));
    const t = setTimeout(onDone, 650);
    return () => clearTimeout(t);
  }, [arrived, pulse, ticker, onDone]);

  const cardStyle = useAnimatedStyle(() => {
    const p = Math.min(1, flight.get());
    // Curved path: drifts right first, then drops onto the tab.
    const x = start.x + (end.x - start.x) * Math.sqrt(p);
    const y = start.y + (end.y - start.y) * p * p;
    const scale = 1 - 0.78 * p;
    return {
      opacity: p > 0.96 ? 0 : 1,
      transform: [
        { translateX: x - CARD_W / 2 },
        { translateY: y - CARD_H / 2 },
        { rotate: `${p * 12}deg` },
        { scale },
      ],
    };
  });
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: arrived ? 1 : 0,
    transform: [{ scale: 0.4 + pulse.get() * 0.6 }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: arrived ? Math.max(0, 1 - pulse.get() * 0.85) : 0,
    transform: [{ scale: 0.6 + pulse.get() * 0.9 }],
  }));

  const tickerStyle = useAnimatedStyle(() => ({
    opacity: ticker.get() < 0.2 ? ticker.get() * 5 : 1 - (ticker.get() - 0.2) / 0.8,
    transform: [{ translateY: -ticker.get() * 34 }],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[styles.card, { backgroundColor: colors.card }, cardStyle]}>
        <View style={styles.cardTile}>
          <Aura families={reward.families} width={CARD_W - 12} height={CARD_W - 12} />
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <BottleSilhouette liquidFamily={reward.families[0]} scale={((CARD_W - 12) * 0.6) / 64} />
          </View>
        </View>
        {reward.name ? (
          <Text style={[styles.cardName, { color: colors.text }]} numberOfLines={1}>
            {reward.name}
          </Text>
        ) : null}
        {reward.brand ? (
          <Text style={[styles.cardHouse, { color: colors.tertiaryText }]} numberOfLines={1}>
            {reward.brand}
          </Text>
        ) : null}
      </Animated.View>

      <View style={[styles.anchor, { left: end.x, top: end.y }]}>
        <Animated.View style={[styles.ring, { borderColor: colors.accent }, ringStyle]} />
        {arrived ? <MistBurst color={colors.accent} direction="around" count={10} spread={30} /> : null}
        {/* Collection count badge on the tab. */}
        <Animated.View style={[styles.badge, { backgroundColor: colors.accent }, badgeStyle]}>
          <Text style={[styles.badgeText, { color: colors.onAccent }]}>{reward.count}</Text>
        </Animated.View>
        <Animated.View style={[styles.tickerWrap, tickerStyle]}>
          <Text style={[styles.ticker, { color: colors.accentText }]}>+1</Text>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    left: 0,
    top: 0,
    width: CARD_W,
    height: CARD_H,
    padding: 6,
    borderRadius: 14,
    borderCurve: "continuous",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  cardTile: {
    width: CARD_W - 12,
    height: CARD_W - 12,
    borderRadius: 10,
    overflow: "hidden",
  },
  center: { alignItems: "center", justifyContent: "center" },
  cardName: { fontSize: 11, fontWeight: "700", marginTop: 4 },
  cardHouse: { fontSize: 9 },
  badge: {
    position: "absolute",
    left: 14,
    top: -30,
    minWidth: 26,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 12, fontWeight: "800", fontVariant: ["tabular-nums"] },
  // A zero-size point on the tab icon that everything centres on.
  anchor: { position: "absolute", width: 0, height: 0, alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", width: 44, height: 44, borderRadius: 22, borderWidth: 2.5 },
  tickerWrap: { position: "absolute", top: -34, left: -34 },
  ticker: { fontSize: 16, fontWeight: "800" },
});
