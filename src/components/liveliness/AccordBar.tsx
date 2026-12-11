import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../ui/Text";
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
  maxPercent,
}: {
  family: AccordFamily;
  percent: number;
  label?: string;
  // Position in the stack, for the staggered draw-in.
  index?: number;
  // The largest percent in the stack. Bars are drawn relative to it so the
  // strongest accord fills most of the track; the text stays the true share.
  maxPercent?: number;
}) {
  const { theme, colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, percent));
  const width = maxPercent ? (clamped / Math.max(1, maxPercent)) * 86 : clamped;
  const fill = useSharedValue(reduceMotion ? width : 0);

  useEffect(() => {
    if (reduceMotion) {
      fill.set(width);
      return;
    }
    fill.set(withDelay(index * motion.stagger, withTiming(width, motion.base)));
  }, [width, index, reduceMotion, fill]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.get()}%` }));
  const name = label ?? accordLabel(family, "short");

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
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  label: { width: 100, fontSize: 15 },
  track: { flex: 1, height: 10, borderRadius: 5, overflow: "hidden" },
  fill: { height: 10, borderRadius: 5 },
  percent: { width: 44, textAlign: "right", fontSize: 14, fontVariant: ["tabular-nums"] },
});
