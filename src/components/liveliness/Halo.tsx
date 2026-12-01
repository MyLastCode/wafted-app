import { BlurMask, Canvas, Circle } from "@shopify/react-native-skia";
import { memo } from "react";
import { View } from "react-native";

// A soft blurred pool of colour (Skia on iOS/Android; Halo.web.tsx on web).
// Animate it by wrapping it in an Animated.View.
function HaloBase({ size, color, opacity = 0.6 }: { size: number; color: string; opacity?: number }) {
  const r = size * 0.28;
  return (
    <View pointerEvents="none" style={{ width: size, height: size }}>
      <Canvas style={{ width: size, height: size }}>
        <Circle cx={size / 2} cy={size / 2} r={r} color={color} opacity={opacity}>
          <BlurMask blur={size * 0.12} style="normal" />
        </Circle>
      </Canvas>
    </View>
  );
}

export const Halo = memo(HaloBase);
