import { ReactNode, useEffect, useState } from "react";
import { LayoutChangeEvent, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../ui/Text";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { motion } from "../../constants/motion";
import { radii } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";
import { haptics } from "../../lib/haptics";

export type Segment<T extends string> = {
  value: T;
  label: string;
  icon?: (color: string) => ReactNode;
};

// Two or more options with a thumb that slides to the selected one.
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Segment<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { colors, theme } = useTheme();
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const segmentW = width > 0 ? (width - 4) / options.length : 0;
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useSharedValue(0);

  useEffect(() => {
    const target = index * segmentW;
    x.set(reduceMotion ? target : withTiming(target, motion.base));
  }, [index, segmentW, reduceMotion, x]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }],
  }));

  return (
    <View
      style={[
        styles.track,
        { backgroundColor: theme === "dark" ? colors.card : colors.placeholder },
      ]}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="tablist"
    >
      {segmentW > 0 ? (
        <Animated.View
          style={[
            styles.thumb,
            {
              width: segmentW,
              backgroundColor: theme === "dark" ? colors.cardRaised : colors.background,
            },
            thumbStyle,
          ]}
        />
      ) : null}
      {options.map((o) => {
        const selected = o.value === value;
        const color = selected ? colors.text : colors.secondaryText;
        return (
          <Pressable
            key={o.value}
            style={styles.segment}
            onPress={() => {
              if (selected) return;
              haptics.select();
              onChange(o.value);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={o.label}
          >
            {o.icon?.(color)}
            <Text style={[styles.label, { color }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    borderRadius: radii.md,
    borderCurve: "continuous",
    padding: 2,
  },
  thumb: {
    position: "absolute",
    top: 2,
    bottom: 2,
    left: 2,
    borderRadius: radii.sm,
    borderCurve: "continuous",
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 7,
  },
  label: { fontSize: 13, fontWeight: "600" },
});
