import { ReactNode, useEffect } from "react";
import { Modal, Pressable, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { radii } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";

const SPRING = { damping: 24, stiffness: 260, mass: 0.9 };

// A bottom sheet you can drag down to close. It follows your finger, closes
// past a threshold (or on a quick flick), and springs back otherwise. The
// spring picks up from wherever the sheet is, so grabbing it mid-animation
// just works.
export function BottomSheet({
  visible,
  onClose,
  children,
  style,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const height = useSharedValue(800);
  const translateY = useSharedValue(800);

  // Slide up from just below the screen each time it opens.
  useEffect(() => {
    if (visible) {
      translateY.set(height.get());
      translateY.set(withSpring(0, SPRING));
    }
  }, [visible, height, translateY]);

  const pan = usePanGesture({
    // Taps on the options still work; only a real drag starts this.
    activeOffsetY: [-10, 10],
    failOffsetX: [-20, 20],
    onUpdate: (e) => {
      "worklet";
      // Dragging up resists instead of moving freely.
      translateY.set(e.translationY > 0 ? e.translationY : e.translationY / 6);
    },
    onDeactivate: (e) => {
      "worklet";
      const pastThreshold = e.translationY > Math.min(140, height.get() * 0.35);
      if (pastThreshold || e.velocityY > 900) {
        translateY.set(
          withTiming(height.get(), { duration: 180 }, (done) => {
            if (done) scheduleOnRN(onClose);
          }),
        );
      } else {
        translateY.set(withSpring(0, { ...SPRING, velocity: e.velocityY }));
      }
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      {/* Gestures inside a Modal need their own root on Android. */}
      <GestureHandlerRootView style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <GestureDetector gesture={pan}>
          <Animated.View
            onLayout={(e) => {
              height.set(e.nativeEvent.layout.height);
            }}
            style={[
              styles.sheet,
              {
                backgroundColor: colors.card,
                paddingBottom: Math.max(insets.bottom, 16) + 12,
              },
              style,
              sheetStyle,
            ]}
          >
            <View style={styles.handleArea}>
              <View style={[styles.handle, { backgroundColor: colors.border }]} />
            </View>
            {children}
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  sheet: {
    borderTopLeftRadius: radii.xl + 4,
    borderTopRightRadius: radii.xl + 4,
    borderCurve: "continuous",
    paddingHorizontal: 16,
  },
  handleArea: { alignItems: "center", paddingTop: 8, paddingBottom: 6 },
  handle: { width: 36, height: 5, borderRadius: 3 },
});
