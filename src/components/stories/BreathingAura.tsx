import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { AccordFamily } from "../../constants/accords";
import { Aura } from "../liveliness/Aura";

// A full-bleed aura that slowly swells and turns, so a story never sits
// still. Static under Reduce Motion.
export function BreathingAura({
  families,
  width,
  height,
  surface,
  opacity = 0.85,
}: {
  families: AccordFamily[];
  width: number;
  height: number;
  surface: string;
  opacity?: number;
}) {
  const reduceMotion = useReducedMotion();
  const breath = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    breath.set(
      withRepeat(withTiming(1, { duration: 6000, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
  }, [reduceMotion, breath]);
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: 1.05 + 0.07 * breath.get() }, { rotate: `${breath.get() * 4}deg` }],
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Aura families={families} width={width} height={height} surface={surface} opacity={opacity} />
    </Animated.View>
  );
}
