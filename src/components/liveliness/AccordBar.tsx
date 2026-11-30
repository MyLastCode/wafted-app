import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { AccordFamily, accordColor, accordLabel } from "../../constants/accords";
import { motion } from "../../constants/motion";
import { useTheme } from "../../context/ThemeContext";

// Label · rounded track with the accord colour · percentage. The label and
// percentage always show, so colour is never the only signal.
export function AccordBar({
  family,
  percent,
  label,
  index = 0,
}: {
  family: AccordFamily;
  percent: number;
  label?: string;
  // Position in the stack, for the staggered draw-in.
  index?: number;
}) {
  const { theme, colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, percent));
  const fill = useSharedValue(reduceMotion ? clamped : 0);

  useEffect(() => {
    if (reduceMotion) {
      fill.set(clamped);
      return;
    }
    fill.set(withDelay(index * motion.stagger, withTiming(clamped, motion.base)));
  }, [clamped, index, reduceMotion, fill]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.get()}%` }));
  const name = label ?? accordLabel(family);

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${name}, ${clamped} percent`}
    >
      <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>
        {name}
      </Text>
      <View style={[styles.track, { backgroundColor: colors.placeholder }]}>
        <Animated.View
          style={[styles.fill, { backgroundColor: accordColor(family, theme) }, fillStyle]}
        />
      </View>
      <Text style={[styles.percent, { color: colors.secondaryText }]}>{clamped}%</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  label: { width: 92, fontSize: 13, fontWeight: "500" },
  track: { flex: 1, height: 10, borderRadius: 5, overflow: "hidden" },
  fill: { height: 10, borderRadius: 5 },
  percent: { width: 38, textAlign: "right", fontSize: 13, fontVariant: ["tabular-nums"] },
});
