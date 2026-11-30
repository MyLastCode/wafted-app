import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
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
import { MistBurst } from "./MistBurst";

// The one fully "juiced" action: Add to Collection.
//   1. (Button press scale is on the button itself.)
//   2. The bottle's aura orb flies along a curve to the Collection tab.
//   3. The tab pulses with a mint ring and a "+1" floats up: success haptic.
//   4. Mist bursts out of the tab icon (and the spritz sound, if it's on).
//   5. Toast: "Added to your shelf · N fragrances".
// Under Reduce Motion it's only the haptic and the toast.

type Reward = { key: number; families: AccordFamily[]; count: number };

const RewardContext = createContext<((r: Omit<Reward, "key">) => void) | null>(null);

export function useAddReward() {
  const ctx = useContext(RewardContext);
  if (!ctx) throw new Error("useAddReward must be used inside AddRewardProvider");
  return ctx;
}

// Collection is the third of three tabs (Discover · Feed · Collection).
const TAB_COUNT = 3;
const COLLECTION_TAB_INDEX = 2;
const ORB = 96;

function toastMessage(count: number) {
  return `Added to your shelf · ${count} ${count === 1 ? "fragrance" : "fragrances"}`;
}

export function AddRewardProvider({ children }: { children: ReactNode }) {
  const [reward, setReward] = useState<Reward | null>(null);
  const showSuccess = useSuccessToast();
  const reduceMotion = useReducedMotion();

  const celebrate = useCallback(
    (r: Omit<Reward, "key">) => {
      if (reduceMotion) {
        haptics.success();
        showSuccess(toastMessage(r.count));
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
            showSuccess(toastMessage(reward.count));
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

  // Start a little above the middle of the screen (where the card was);
  // end on the Collection tab icon.
  const start = { x: W / 2, y: H * 0.38 };
  const end = {
    x: (W / TAB_COUNT) * (COLLECTION_TAB_INDEX + 0.5),
    y: H - insets.bottom - 32,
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

  const orbStyle = useAnimatedStyle(() => {
    const p = Math.min(1, flight.get());
    // Curved path: straight across, arcing up on the way.
    const x = start.x + (end.x - start.x) * p;
    const y = start.y + (end.y - start.y) * p - Math.sin(Math.PI * p) * 90;
    const scale = 1 - 0.72 * p;
    return {
      opacity: p > 0.97 ? 0 : 1,
      transform: [
        { translateX: x - ORB / 2 },
        { translateY: y - ORB / 2 },
        { scale },
      ],
    };
  });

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
      <Animated.View style={[styles.orb, orbStyle]}>
        <Aura families={reward.families} width={ORB} height={ORB} borderRadius={ORB / 2} />
      </Animated.View>

      <View style={[styles.anchor, { left: end.x, top: end.y }]}>
        <Animated.View style={[styles.ring, { borderColor: colors.accent }, ringStyle]} />
        {arrived ? <MistBurst color={colors.accent} direction="around" count={10} spread={30} /> : null}
        <Animated.View style={[styles.tickerWrap, tickerStyle]}>
          <Text style={[styles.ticker, { color: colors.accentText }]}>+1</Text>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  orb: {
    position: "absolute",
    left: 0,
    top: 0,
    width: ORB,
    height: ORB,
    borderRadius: ORB / 2,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
  },
  // A zero-size point on the tab icon that everything centres on.
  anchor: { position: "absolute", width: 0, height: 0, alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", width: 44, height: 44, borderRadius: 22, borderWidth: 2.5 },
  tickerWrap: { position: "absolute", top: -34 },
  ticker: { fontSize: 16, fontWeight: "800" },
});
